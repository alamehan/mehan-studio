import type { CrowdSpec } from "@mehan-studio/schema";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";
import { kitPartGeometry } from "../rig/AccessoryKit.js";
import { type ColorSlot, type PivotName, type SpeciesDef, speciesDef } from "./CrowdSpecies.js";

/**
 * Crowds, herds, flocks, schools and swarms: up to a few hundred light figures per act, one
 * instanced draw call per body part (plus its ink outline) for all of them. Every figure's place,
 * heading and limb pose is a closed-form function of time, so seeking anywhere is exact.
 */

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface FigureSeed {
  /** Base place on the ground (x, z), height for airborne figures. */
  x: number;
  z: number;
  y: number;
  yaw: number;
  phase: number;
  scale: number;
  /** 0..1 along the walking lane (walkers), or orbit angle (fliers). */
  lane: number;
  rnd: [number, number, number, number];
  colors: Partial<Record<ColorSlot, number>>;
}

interface FigurePose {
  position: [number, number, number];
  yaw: number;
  /** Extra pitch of the whole figure (fliers bank and dive). */
  pitch: number;
  bob: number;
  scale: number;
  pivots: Partial<Record<PivotName, [number, number, number]>>;
}

const DEG = Math.PI / 180;

function pick<T>(list: readonly T[] | undefined, r: number): T | undefined {
  if (!list || list.length === 0) return undefined;
  return list[Math.min(list.length - 1, Math.floor(r * list.length))];
}

function smooth01(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

/** Where each figure of a crowd starts: the formation inside its area. */
function crowdFormation(spec: CrowdSpec, def: SpeciesDef): FigureSeed[] {
  const rnd = mulberry((spec.seed * 2654435761) ^ 0x51ed);
  const n = spec.count;
  const { x: cx, z: cz, width: w, depth: d } = spec.area;
  const size = spec.sizeScale;
  const spacing = Math.max(0.2, def.footprint * 2.1 * size);
  const facing = spec.facingDeg * DEG;
  const airborne = spec.activity === "fly" || spec.activity === "swim" || spec.formation === "swarm";
  const alt = spec.altitude ?? def.airborne?.altitude ?? [0.6, 3];
  const out: FigureSeed[] = [];
  const taken: Array<[number, number]> = [];
  const free = (x: number, z: number): boolean => taken.every(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 >= spacing * spacing * 0.8);
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / Math.max(0.5, d))));
  const rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i += 1) {
    let x = cx;
    let z = cz;
    let yaw = facing;
    switch (spec.formation) {
      case "line": {
        x = cx - w / 2 + ((i + 0.5) / n) * w;
        z = cz + (rnd() - 0.5) * Math.min(d, spacing) * 0.4;
        break;
      }
      case "rows":
      case "march": {
        const c = i % cols;
        const r = Math.floor(i / cols);
        x = cx - w / 2 + ((c + 0.5) / cols) * w + (rnd() - 0.5) * 0.1;
        z = cz - d / 2 + ((r + 0.5) / rows) * d + (rnd() - 0.5) * 0.1;
        break;
      }
      case "ring": {
        // An arc behind the middle of the area (the side away from the usual cameras), facing in.
        const a = Math.PI * (1.08 + (n === 1 ? 0.42 : (i / (n - 1)) * 0.84));
        const rr = Math.min(w, d * 2) / 2;
        x = cx + Math.cos(a) * rr;
        z = cz + Math.sin(a) * rr * 0.75;
        yaw = Math.atan2(cx - x, cz - z);
        break;
      }
      default: {
        // cluster, scatter, swarm: spaced random places (a disc for clusters, the rectangle otherwise).
        for (let tries = 0; tries < 14; tries += 1) {
          if (spec.formation === "cluster") {
            const a = rnd() * Math.PI * 2;
            const r = Math.sqrt(rnd());
            x = cx + Math.cos(a) * r * w * 0.5;
            z = cz + Math.sin(a) * r * d * 0.5;
          } else {
            x = cx + (rnd() - 0.5) * w;
            z = cz + (rnd() - 0.5) * d;
          }
          if (airborne || free(x, z)) break;
        }
        yaw = facing + (rnd() - 0.5) * (spec.formation === "cluster" ? 1.2 : 2.4);
        break;
      }
    }
    taken.push([x, z]);
    const r1 = rnd();
    const r2 = rnd();
    const r3 = rnd();
    const r4 = rnd();
    const colors: Partial<Record<ColorSlot, number>> = {};
    for (const slot of Object.keys(def.palettes) as ColorSlot[]) {
      const list = slot === "outfit" && spec.palette && spec.palette.length > 0 ? spec.palette : def.palettes[slot];
      // Animals keep their own colours; a crowd palette only dresses people.
      const c = pick<number>(list, rnd());
      if (c !== undefined) colors[slot] = c;
    }
    out.push({
      x,
      z,
      y: airborne ? alt[0] + r3 * (alt[1] - alt[0]) : 0,
      yaw,
      phase: r1 * Math.PI * 2,
      scale: size * (def.family === "biped" ? 0.9 + r2 * 0.2 : 0.85 + r2 * 0.3),
      lane: r4,
      rnd: [r1, r2, r3, r4],
      colors,
    });
  }
  return out;
}

/** Wraps a coordinate into [lo, lo + span). */
function wrap(v: number, lo: number, span: number): number {
  return lo + ((((v - lo) % span) + span) % span);
}

/** The pose of one figure at a time: closed form in `t`. */
function figurePoseAt(spec: CrowdSpec, def: SpeciesDef, f: FigureSeed, t: number): FigurePose {
  const { x: cx, z: cz, width: w, depth: d } = spec.area;
  const act = spec.activity;
  const size = f.scale;
  const speed = def.speed * size * (0.85 + f.rnd[1] * 0.3);
  const hz = def.stepHz / Math.sqrt(Math.max(0.2, size));
  const ph = spec.formation === "march" ? 0 : f.phase;
  const pivots: FigurePose["pivots"] = {};
  let px = f.x;
  let py = f.y;
  let pz = f.z;
  let yaw = f.yaw;
  let pitch = 0;
  let bob = 0;
  let scale = size;

  const moving = act === "walk" || spec.formation === "march";
  const airborne = act === "fly" || act === "swim" || spec.formation === "swarm" || (def.airborne !== undefined && act !== "idle" && act !== "graze" && act !== "walk");

  if (airborne && (def.family === "flyer" || def.family === "fish")) {
    const schooling = def.family === "fish" || (def.family === "flyer" && def.speed > 2);
    if (schooling) {
      // A flock or school: the group circles the area's middle; each member keeps its offset.
      const rr = Math.max(1, Math.min(w, d) * 0.32);
      const omega = (speed / rr) * 0.8;
      const a = t * omega + (spec.seed % 7);
      const gx = cx + Math.cos(a) * rr;
      const gz = cz + Math.sin(a) * rr * 0.7;
      const offR = Math.min(w, d) * 0.18;
      px = gx + (f.rnd[0] - 0.5) * offR * 2 + Math.sin(t * 0.9 + f.phase) * 0.25 * size;
      pz = gz + (f.rnd[3] - 0.5) * offR * 2 + Math.cos(t * 0.8 + f.phase) * 0.25 * size;
      py = f.y + Math.sin(t * 0.7 + f.phase) * 0.35;
      yaw = Math.atan2(-Math.sin(a), Math.cos(a) * 0.7);
      pitch = Math.sin(t * 0.7 + f.phase) * 0.12;
    } else {
      // A swarm: each one on its own looping path.
      const ax = w * 0.45;
      const az = d * 0.45;
      const w1 = 0.23 + f.rnd[0] * 0.25;
      const w2 = 0.19 + f.rnd[2] * 0.25;
      px = f.x * 0.3 + cx * 0.7 + Math.sin(t * w1 + f.phase) * ax;
      pz = f.z * 0.3 + cz * 0.7 + Math.sin(t * w2 + f.phase * 1.7) * az;
      py = f.y + Math.sin(t * 1.3 + f.phase) * 0.3;
      const vx = Math.cos(t * w1 + f.phase) * ax * w1;
      const vz = Math.cos(t * w2 + f.phase * 1.7) * az * w2;
      yaw = Math.atan2(vx, vz);
    }
    const flapHz = def.stepHz;
    const flap = def.family === "fish" ? Math.sin(t * Math.PI * 2 * flapHz + f.phase) : Math.sin(t * Math.PI * 2 * flapHz + f.phase);
    if (def.family === "fish") {
      pivots.tail = [0, flap * 0.5, 0];
      pivots.body = [0, -flap * 0.08, 0];
      pivots.wingL = [0, 0, 0.3 + flap * 0.2];
      pivots.wingR = [0, 0, -0.3 - flap * 0.2];
    } else {
      // Big birds glide between wingbeats.
      const glide = def.speed > 4 && Math.sin(t * 0.6 + f.phase) > 0.3 ? 0.15 : 1;
      pivots.wingL = [0, 0, flap * 0.9 * glide + 0.1];
      pivots.wingR = [0, 0, -flap * 0.9 * glide - 0.1];
      pivots.tail = [Math.sin(t * 2 + f.phase) * 0.1, 0, 0];
    }
    return { position: [px, py, pz], yaw, pitch, bob: 0, scale, pivots };
  }

  if (moving) {
    // Walk along the heading inside the area; figures leaving one side come back in on the other,
    // shrinking away near the edges so nobody pops.
    const dirX = Math.sin(f.yaw);
    const dirZ = Math.cos(f.yaw);
    const alongX = Math.abs(dirX) >= Math.abs(dirZ);
    const span = alongX ? w : d;
    const lo = alongX ? cx - w / 2 : cz - d / 2;
    const base = alongX ? f.x : f.z;
    const dirSign = alongX ? Math.sign(dirX) || 1 : Math.sign(dirZ) || 1;
    const along = wrap(base + dirSign * speed * t, lo, span);
    if (alongX) px = along;
    else pz = along;
    const u = (along - lo) / span;
    scale = size * smooth01(Math.min(u, 1 - u) / 0.07);
  }

  const cyc = t * Math.PI * 2 * hz + ph;
  const s = Math.sin(cyc);
  switch (def.family) {
    case "biped": {
      if (moving) {
        pivots.legL = [s * 0.55, 0, 0];
        pivots.legR = [-s * 0.55, 0, 0];
        pivots.armL = [-s * 0.5, 0, 0.06];
        pivots.armR = [s * 0.5, 0, -0.06];
        pivots.body = [0.06, 0, 0];
        bob = Math.abs(Math.cos(cyc)) * 0.045;
      } else if (act === "work") {
        const k = Math.sin(t * 2.6 + f.phase);
        pivots.body = [0.32 + k * 0.2, 0, 0];
        pivots.armL = [-1.1 - k * 0.8, 0, 0.1];
        pivots.armR = [-1.1 - k * 0.8, 0, -0.1];
        pivots.legL = [-0.15, 0, 0];
        pivots.legR = [0.1, 0, 0];
        pivots.head = [-0.2, 0, 0];
      } else if (act === "cheer") {
        const k = Math.sin(t * 5 + f.phase);
        pivots.armL = [0, 0, 2.5 + k * 0.25];
        pivots.armR = [0, 0, -2.5 - k * 0.25];
        bob = Math.max(0, Math.sin(t * 5 + f.phase)) * 0.14;
        pivots.head = [-0.15, 0, 0];
      } else {
        pivots.body = [0, 0, Math.sin(t * 0.9 + f.phase) * 0.03];
        pivots.head = [Math.sin(t * 0.37 + f.phase) * 0.06, Math.sin(t * 0.41 + f.phase * 1.3) * 0.45, 0];
        pivots.armL = [Math.sin(t * 0.8 + f.phase) * 0.06, 0, 0.08];
        pivots.armR = [Math.sin(t * 0.8 + f.phase + 1) * 0.06, 0, -0.08];
        bob = Math.sin(t * 1.6 + f.phase) * 0.006;
      }
      break;
    }
    case "quad": {
      if (moving) {
        if (def.hop) {
          const hop = Math.abs(Math.sin(cyc));
          bob = hop * 0.14 * size;
          pivots.legFL = [-hop * 0.5, 0, 0];
          pivots.legFR = [-hop * 0.5, 0, 0];
          pivots.legBL = [hop * 0.7, 0, 0];
          pivots.legBR = [hop * 0.7, 0, 0];
        } else {
          pivots.legFL = [s * 0.45, 0, 0];
          pivots.legBR = [s * 0.45, 0, 0];
          pivots.legFR = [-s * 0.45, 0, 0];
          pivots.legBL = [-s * 0.45, 0, 0];
          bob = Math.abs(Math.cos(cyc)) * 0.025 * size;
          pivots.head = [Math.sin(cyc * 2) * 0.05, 0, 0];
        }
      } else if (act === "graze") {
        const down = smooth01((Math.sin(t * 0.35 + f.phase) + 0.3) * 1.4);
        pivots.head = [0.15 + down * 0.65, Math.sin(t * 0.2 + f.phase) * 0.15, 0];
        // Grazers drift a little over time.
        px += Math.sin(t * 0.06 + f.phase) * 0.5 * size;
        pz += Math.cos(t * 0.05 + f.phase) * 0.3 * size;
        yaw += Math.sin(t * 0.07 + f.phase) * 0.5;
      } else {
        pivots.head = [Math.sin(t * 0.5 + f.phase) * 0.08, Math.sin(t * 0.33 + f.phase) * 0.5, 0];
        bob = Math.sin(t * 1.4 + f.phase) * 0.006 * size;
      }
      pivots.tail = [0, Math.sin(t * (act === "idle" ? 4 : 2.2) + f.phase) * 0.45, 0];
      break;
    }
    case "bird": {
      if (moving) {
        pivots.legL = [s * 0.6, 0, 0];
        pivots.legR = [-s * 0.6, 0, 0];
        if (def.waddle) pivots.body = [0, 0, s * 0.12];
        bob = Math.abs(Math.cos(cyc)) * 0.02;
        pivots.head = [Math.sin(cyc * 2) * 0.12, 0, 0];
      } else {
        // Pecking and looking about.
        const peck = Math.max(0, Math.sin(t * 1.7 + f.phase)) ** 6;
        pivots.head = [peck * 0.9, Math.sin(t * 0.6 + f.phase) * 0.6, 0];
        pivots.body = [peck * 0.35, 0, 0];
      }
      const flutter = Math.max(0, Math.sin(t * 0.5 + f.phase)) ** 12;
      pivots.wingL = [0, 0, flutter * Math.sin(t * 30) * 0.5];
      pivots.wingR = [0, 0, -flutter * Math.sin(t * 30) * 0.5];
      break;
    }
    case "insect": {
      const crawl = moving || act === "work";
      const k = crawl ? s * 0.45 : Math.sin(t * 1.2 + f.phase) * 0.05;
      pivots.legL = [0, k, 0];
      pivots.legR = [0, -k, 0];
      pivots.head = [Math.sin(t * 3 + f.phase) * 0.08, Math.sin(t * 1.3 + f.phase) * 0.2, 0];
      bob = crawl ? Math.abs(Math.cos(cyc)) * 0.008 * size : 0;
      if (act === "work" && !moving) {
        // Working ants shuttle back and forth a little.
        px += Math.sin(t * 0.8 + f.phase) * 0.35 * size;
        yaw += Math.cos(t * 0.8 + f.phase) > 0 ? 0 : Math.PI;
      }
      break;
    }
    case "flyer":
    case "fish": {
      // Resting on the ground (a bee on a flower, a fish on the bottom): wings slowly open and close.
      const k = Math.sin(t * 1.5 + f.phase) * 0.3;
      pivots.wingL = [0, 0, 0.4 + k];
      pivots.wingR = [0, 0, -0.4 - k];
      break;
    }
  }
  return { position: [px, py, pz], yaw, pitch, bob, scale, pivots };
}

/** Every figure's position at a time (tests and probes). */
export function crowdPositionsAt(spec: CrowdSpec, t: number): Array<[number, number, number]> {
  const def = speciesDef(spec.species, spec.accessory);
  return crowdFormation(spec, def).map((f) => figurePoseAt(spec, def, f, t).position);
}

const INK_VERT = /* glsl */ `
  uniform float uThickness;
  void main() {
    #ifdef USE_INSTANCING
      mat4 im = instanceMatrix;
    #else
      mat4 im = mat4(1.0);
    #endif
    float s = max(length(im[0].xyz), 1e-4);
    float k = uThickness * min(1.0, s / 0.6) / s;
    vec3 p = position + normalize(normal) * k;
    gl_Position = projectionMatrix * modelViewMatrix * im * vec4(p, 1.0);
  }
`;
const INK_FRAG = /* glsl */ `
  uniform vec3 uInk;
  void main() { gl_FragColor = vec4(uInk, 1.0); }
`;

interface MountedCrowd {
  spec: CrowdSpec;
  def: SpeciesDef;
  figures: FigureSeed[];
  meshes: Array<{ mesh: THREE.InstancedMesh; pivot: PivotName; ink?: THREE.InstancedMesh }>;
  pivotOrder: PivotName[];
}

export class CrowdSystem {
  readonly root = new THREE.Group();
  private readonly crowds: MountedCrowd[] = [];

  constructor(opts: { crowds: readonly CrowdSpec[]; pool: DisposablePool }) {
    this.root.name = "crowd-system";
    if (opts.crowds.length === 0) return;
    const { pool } = opts;
    const ramp = pool.track(new THREE.DataTexture(new Uint8Array([168, 164, 170, 255, 226, 224, 222, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat));
    ramp.minFilter = THREE.NearestFilter;
    ramp.magFilter = THREE.NearestFilter;
    ramp.generateMipmaps = false;
    ramp.needsUpdate = true;
    const toon = pool.track(new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: ramp }));
    const glass = pool.track(new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false }));
    const ink = pool.track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { uThickness: { value: 0.011 }, uInk: { value: new THREE.Color(0x161b26) } },
        vertexShader: INK_VERT,
        fragmentShader: INK_FRAG,
      }),
    );
    const tmpColor = new THREE.Color();
    for (const spec of opts.crowds) {
      const def = speciesDef(spec.species, spec.accessory);
      const figures = crowdFormation(spec, def);
      const n = figures.length;
      const group = new THREE.Group();
      group.name = `crowd:${spec.id}`;
      const meshes: MountedCrowd["meshes"] = [];
      for (const part of def.parts) {
        const geo = pool.track(kitPartGeometry(part.kit));
        const mesh = new THREE.InstancedMesh(geo, part.glass ? glass : toon, n);
        mesh.frustumCulled = false;
        mesh.castShadow = !part.glass && Math.max(...part.kit.size) > 0.08;
        mesh.receiveShadow = false;
        for (let i = 0; i < n; i += 1) {
          const c = typeof part.color === "number" ? part.color : (figures[i]!.colors[part.color] ?? 0xcccccc);
          mesh.setColorAt(i, tmpColor.setHex(c));
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        group.add(mesh);
        let inkMesh: THREE.InstancedMesh | undefined;
        if (part.ink) {
          inkMesh = new THREE.InstancedMesh(geo, ink, n);
          inkMesh.instanceMatrix = mesh.instanceMatrix;
          inkMesh.frustumCulled = false;
          group.add(inkMesh);
        }
        meshes.push({ mesh, pivot: part.pivot, ...(inkMesh ? { ink: inkMesh } : {}) });
      }
      // Parents before children.
      const order: PivotName[] = [];
      const visit = (p: PivotName): void => {
        if (order.includes(p)) return;
        const parent = def.pivots[p]?.parent;
        if (parent && parent !== "root") visit(parent);
        order.push(p);
      };
      for (const p of Object.keys(def.pivots) as PivotName[]) visit(p);
      this.crowds.push({ spec, def, figures, meshes, pivotOrder: order });
      this.root.add(group);
    }
  }

  /** Figures drawn in all crowds. */
  get figureCount(): number {
    return this.crowds.reduce((a, c) => a + c.figures.length, 0);
  }

  evaluateAt(timeSec: number): void {
    const rootM = new THREE.Matrix4();
    const tmp = new THREE.Matrix4();
    const rot = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const pivotM = new Map<PivotName, THREE.Matrix4>();
    for (const c of this.crowds) {
      for (const p of c.pivotOrder) if (!pivotM.has(p)) pivotM.set(p, new THREE.Matrix4());
      for (let i = 0; i < c.figures.length; i += 1) {
        const f = c.figures[i]!;
        const pose = figurePoseAt(c.spec, c.def, f, timeSec);
        q.setFromEuler(e.set(pose.pitch, pose.yaw, 0, "YXZ"));
        pos.set(pose.position[0], pose.position[1] + pose.bob, pose.position[2]);
        scl.setScalar(Math.max(1e-4, pose.scale));
        rootM.compose(pos, q, scl);
        for (const p of c.pivotOrder) {
          const pv = c.def.pivots[p]!;
          const parent = pv.parent === "root" ? rootM : pivotM.get(pv.parent)!;
          const r = pose.pivots[p];
          const m = pivotM.get(p)!;
          if (!r) {
            m.copy(parent);
            continue;
          }
          const [ax, ay, az] = pv.at;
          rot.makeRotationFromEuler(e.set(r[0], r[1], r[2], "XYZ"));
          tmp.makeTranslation(ax, ay, az).multiply(rot);
          rot.makeTranslation(-ax, -ay, -az);
          m.multiplyMatrices(parent, tmp.multiply(rot));
        }
        for (const part of c.meshes) {
          const m = part.pivot === "root" ? rootM : (pivotM.get(part.pivot) ?? rootM);
          part.mesh.setMatrixAt(i, out.copy(m));
        }
      }
      for (const part of c.meshes) part.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
