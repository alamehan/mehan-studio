import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";
import { buildVolumetricGodRays } from "./StorybookPrimitives.js";

/**
 * Sets beyond the everyday ground: the sea floor, a rock adrift in space, the world at an
 * insect's scale and the earth cut open. Each keeps a flat, clear stage at y = 0 around the
 * origin (the action and its cameras) and puts its scenery around and behind it.
 */
export interface WorldBuildContext {
  root: THREE.Group;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
  updateHooks: Array<(timeSec: number) => void>;
  seed: number;
}

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Somewhere around the stage that does not stand between the usual cameras and the action. */
function aroundStage(rnd: () => number, minR: number, maxR: number): [number, number] {
  for (let tries = 0; tries < 12; tries += 1) {
    const a = rnd() * Math.PI * 2;
    const r = minR + rnd() * (maxR - minR);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (z < 5 || Math.abs(x) > 11) return [x, z];
  }
  return [(rnd() - 0.5) * 2 * maxR, -minR - rnd() * (maxR - minR)];
}

/** A ground plane, flat within `flatR` and rolling beyond it. */
function rollingGround(size: number, segments: number, flatR: number, amp: number, freq: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const k = THREE.MathUtils.smoothstep(r, flatR, flatR + 10);
    const h = Math.sin(x * freq) * 0.6 + Math.cos(z * freq * 1.3 + 1.1) * 0.5 + Math.sin((x + z) * freq * 0.55) * 0.4;
    pos.setY(i, k * h * amp);
  }
  geo.computeVertexNormals();
  return geo;
}

function instanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: Array<{ p: THREE.Vector3; r: THREE.Euler; s: THREE.Vector3; color?: number }>,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  items.forEach((it, i) => {
    m.compose(it.p, q.setFromEuler(it.r), it.s);
    mesh.setMatrixAt(i, m);
    if (it.color !== undefined) mesh.setColorAt(i, new THREE.Color(it.color));
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The sea floor: sand dunes, rocks, coral gardens, swaying kelp and light falling from above. */
export function buildUnderwaterReef(ctx: WorldBuildContext): void {
  const { root, stylePack, styleParams, pool, updateHooks } = ctx;
  const rnd = mulberry(ctx.seed ^ 0x5eaf100d);
  const sand = new THREE.Mesh(
    pool.track(rollingGround(110, 90, 9, 1.4, 0.17)),
    pool.track(stylePack.createMaterial("stone", { tintHex: 0xd8c89c }, styleParams)),
  );
  sand.receiveShadow = true;
  root.add(sand);

  const rockItems: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 26; i += 1) {
    const [x, z] = aroundStage(rnd, 9, 34);
    const s = 0.9 + rnd() * 2.2;
    rockItems.push({ p: new THREE.Vector3(x, s * 0.25, z), r: new THREE.Euler(rnd(), rnd() * 6, rnd()), s: new THREE.Vector3(s * 1.3, s * 0.7, s), color: [0x5d6b70, 0x6f7c76, 0x4c5a62][i % 3] });
  }
  root.add(instanced(pool.track(new THREE.DodecahedronGeometry(1, 1)), pool.track(stylePack.createMaterial("stone", { tintHex: 0xffffff }, styleParams)), rockItems));

  // Branching coral: stems and round tips in reef colours.
  const coralColors = [0xff7a8a, 0xffa45c, 0xb57cff, 0xffd166, 0x4fd1c5, 0xf472b6] as const;
  const stems: Parameters<typeof instanced>[2] = [];
  const tips: Parameters<typeof instanced>[2] = [];
  for (let c = 0; c < 46; c += 1) {
    const [cx, cz] = aroundStage(rnd, 6.5, 24);
    const color = coralColors[c % coralColors.length]!;
    const branches = 3 + Math.floor(rnd() * 4);
    for (let b = 0; b < branches; b += 1) {
      const h = 0.5 + rnd() * 1.3;
      const tiltX = (rnd() - 0.5) * 0.9;
      const tiltZ = (rnd() - 0.5) * 0.9;
      const base = new THREE.Vector3(cx + (rnd() - 0.5) * 0.6, 0, cz + (rnd() - 0.5) * 0.6);
      const dir = new THREE.Vector3(Math.sin(tiltZ), 1, -Math.sin(tiltX)).normalize();
      const w = 0.07 + rnd() * 0.08;
      stems.push({ p: base.clone().addScaledVector(dir, h / 2), r: new THREE.Euler(tiltX, 0, -tiltZ), s: new THREE.Vector3(w, h, w), color });
      const tip = base.clone().addScaledVector(dir, h);
      const tr = w * 2.2;
      tips.push({ p: tip, r: new THREE.Euler(), s: new THREE.Vector3(tr, tr, tr), color });
    }
  }
  const coralMat = pool.track(stylePack.createMaterial("fabric", { tintHex: 0xffffff }, styleParams));
  root.add(instanced(pool.track(new THREE.CylinderGeometry(0.8, 1, 1, 7)), coralMat, stems));
  root.add(instanced(pool.track(new THREE.SphereGeometry(1, 10, 8)), coralMat, tips));

  // Sea fans: flat discs standing on edge.
  const fans: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 14; i += 1) {
    const [x, z] = aroundStage(rnd, 7, 22);
    const s = 0.8 + rnd() * 1.1;
    fans.push({ p: new THREE.Vector3(x, s * 0.9, z), r: new THREE.Euler(0, rnd() * Math.PI, 0), s: new THREE.Vector3(s, s, s), color: [0xc084fc, 0xfb923c, 0xf43f5e][i % 3] });
  }
  const fanMat = pool.track(stylePack.createMaterial("fabric", { tintHex: 0xffffff, opacity: 0.92 }, styleParams));
  fanMat.side = THREE.DoubleSide;
  root.add(instanced(pool.track(new THREE.CircleGeometry(1, 18)), fanMat, fans));

  // Kelp: tall ribbons that sway with the current.
  const kelpMat = pool.track(stylePack.createMaterial("fabric", { tintHex: 0x557c3a }, styleParams));
  kelpMat.side = THREE.DoubleSide;
  const kelpGeo = pool.track(new THREE.PlaneGeometry(0.42, 1, 1, 10).translate(0, 0.5, 0));
  const kelp: Array<{ mesh: THREE.Mesh; phase: number; amp: number }> = [];
  for (let i = 0; i < 30; i += 1) {
    const [x, z] = aroundStage(rnd, 8, 26);
    const mesh = new THREE.Mesh(kelpGeo, kelpMat);
    mesh.position.set(x, 0, z);
    mesh.scale.set(1 + rnd() * 0.6, 4 + rnd() * 7, 1);
    mesh.rotation.y = rnd() * Math.PI;
    mesh.castShadow = true;
    root.add(mesh);
    kelp.push({ mesh, phase: rnd() * Math.PI * 2, amp: 0.05 + rnd() * 0.06 });
  }
  updateHooks.push((t) => {
    for (const k of kelp) {
      k.mesh.rotation.z = Math.sin(t * 0.7 + k.phase) * k.amp;
      k.mesh.rotation.x = Math.cos(t * 0.5 + k.phase) * k.amp * 0.6;
    }
  });

  root.add(
    buildVolumetricGodRays(
      { enabled: true, intensity: 0.55, colorHex: 0xa5f3fc, origin: [-5, 26, -9], target: [0, 0, 0], beamCount: 6 },
      pool,
    ),
  );
}

/** A rock adrift in space: a cratered platform floating in the void (stars and planet: the sky). */
export function buildSpaceVoid(ctx: WorldBuildContext): void {
  const { root, stylePack, styleParams, pool } = ctx;
  const rnd = mulberry(ctx.seed ^ 0x5bace);
  const topGeo = pool.track(new THREE.CircleGeometry(18, 96));
  topGeo.rotateX(-Math.PI / 2);
  const surface = new THREE.Mesh(topGeo, pool.track(stylePack.createMaterial("stone", { tintHex: 0x8d9099 }, styleParams)));
  surface.receiveShadow = true;
  root.add(surface);

  // The underside: a rough, darker cone of rock, so the platform floats.
  const underGeo = pool.track(new THREE.ConeGeometry(18, 11, 28, 6));
  const up = underGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < up.count; i += 1) {
    const y = up.getY(i);
    if (y > 5.4) continue;
    up.setX(i, up.getX(i) * (0.9 + rnd() * 0.22));
    up.setZ(i, up.getZ(i) * (0.9 + rnd() * 0.22));
  }
  underGeo.computeVertexNormals();
  const under = new THREE.Mesh(underGeo, pool.track(stylePack.createMaterial("stone", { tintHex: 0x4a4e57 }, styleParams)));
  under.rotation.x = Math.PI;
  under.position.y = -5.52;
  root.add(under);

  const craterMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x6e727c }, styleParams));
  const floorMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x5d616b }, styleParams));
  for (let i = 0; i < 7; i += 1) {
    const [x, z] = aroundStage(rnd, 7, 15);
    const r = 0.9 + rnd() * 1.8;
    const rim = new THREE.Mesh(pool.track(new THREE.TorusGeometry(r, r * 0.16, 8, 28)), craterMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.z = 0.55;
    rim.position.set(x, 0.02, z);
    rim.receiveShadow = true;
    const floor = new THREE.Mesh(pool.track(new THREE.CircleGeometry(r, 24)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(x, 0.006, z);
    root.add(rim, floor);
  }
  const boulders: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 22; i += 1) {
    const [x, z] = aroundStage(rnd, 6, 17);
    const s = 0.25 + rnd() * 1.2;
    boulders.push({ p: new THREE.Vector3(x, s * 0.3, z), r: new THREE.Euler(rnd(), rnd() * 6, rnd()), s: new THREE.Vector3(s, s * 0.75, s * 1.1), color: [0x9a9ea8, 0x7c808a][i % 2] });
  }
  root.add(instanced(pool.track(new THREE.DodecahedronGeometry(1, 0)), pool.track(stylePack.createMaterial("stone", { tintHex: 0xffffff }, styleParams)), boulders));
}

/** A blade of grass a few metres tall: tapered, curving away from its base. */
function grassBladeGeometry(): THREE.BufferGeometry {
  const segs = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const v = i / segs;
    const w = 0.5 * (1 - v) ** 0.8;
    const bend = v * v * 0.35;
    positions.push(-w / 2, v, bend, w / 2, v, bend);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** The world at an insect's scale: soil, grass taller than a house, pebbles like boulders, dew. */
export function buildMicroWorld(ctx: WorldBuildContext): void {
  const { root, stylePack, styleParams, pool } = ctx;
  const rnd = mulberry(ctx.seed ^ 0x313c40);
  const soil = new THREE.Mesh(
    pool.track(rollingGround(100, 80, 8, 0.6, 0.3)),
    pool.track(stylePack.createMaterial("stone", { tintHex: 0x6e5236 }, styleParams)),
  );
  soil.receiveShadow = true;
  root.add(soil);

  const blades: Parameters<typeof instanced>[2] = [];
  const greens = [0x5f9e3a, 0x74b347, 0x4c8a2f, 0x8cc152, 0x6aa84f] as const;
  for (let i = 0; i < 380; i += 1) {
    const [x, z] = aroundStage(rnd, 7, 42);
    const h = 3.5 + rnd() * 9;
    blades.push({ p: new THREE.Vector3(x, 0, z), r: new THREE.Euler(0, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25), s: new THREE.Vector3(1 + rnd() * 0.8, h, h), color: greens[i % greens.length]! });
  }
  const bladeMat = pool.track(stylePack.createMaterial("fabric", { tintHex: 0xffffff }, styleParams));
  bladeMat.side = THREE.DoubleSide;
  root.add(instanced(pool.track(grassBladeGeometry()), bladeMat, blades));

  const pebbles: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 16; i += 1) {
    const [x, z] = aroundStage(rnd, 6.5, 24);
    const s = 0.6 + rnd() * 2.6;
    pebbles.push({ p: new THREE.Vector3(x, s * 0.35, z), r: new THREE.Euler(rnd(), rnd() * 6, rnd()), s: new THREE.Vector3(s * 1.2, s * 0.7, s), color: [0xa8a29e, 0x8b8178, 0xc4b8a8][i % 3] });
  }
  root.add(instanced(pool.track(new THREE.IcosahedronGeometry(1, 2)), pool.track(stylePack.createMaterial("stone", { tintHex: 0xffffff }, styleParams)), pebbles));

  // Dew drops: clear spheres on the ground and on pebbles.
  const drops: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 20; i += 1) {
    const [x, z] = aroundStage(rnd, 6, 20);
    const r = 0.25 + rnd() * 0.7;
    drops.push({ p: new THREE.Vector3(x, r * 0.85, z), r: new THREE.Euler(), s: new THREE.Vector3(r, r * 0.9, r) });
  }
  const dropMesh = instanced(pool.track(new THREE.SphereGeometry(1, 20, 14)), pool.track(stylePack.createMaterial("glass", { tintHex: 0xe0f2fe }, styleParams)), drops);
  dropMesh.castShadow = false;
  root.add(dropMesh);

  // A fallen leaf as big as a carpet.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -4.5);
  leafShape.quadraticCurveTo(3.2, -1.5, 0, 4.5);
  leafShape.quadraticCurveTo(-3.2, -1.5, 0, -4.5);
  const leafGeo = pool.track(new THREE.ShapeGeometry(leafShape, 16));
  leafGeo.rotateX(-Math.PI / 2);
  const leaf = new THREE.Mesh(leafGeo, pool.track(stylePack.createMaterial("fabric", { tintHex: 0xb4872f }, styleParams)));
  leaf.position.set(-10.5, 0.06, -8.5);
  leaf.rotation.y = 0.7;
  leaf.receiveShadow = true;
  const rib = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.12, 0.08, 8.6)), pool.track(stylePack.createMaterial("wood", { tintHex: 0x7c5a1e }, styleParams)));
  rib.position.set(-10.5, 0.1, -8.5);
  rib.rotation.y = 0.7;
  root.add(leaf, rib);
}

/** Ground layers of the cut face, from the surface (3.6 m up, so a medium shot holds them all) to the dig floor (0), and their colours. */
const CROSS_SECTION_LAYERS: ReadonlyArray<{ id: string; top: number; bottom: number; hex: number; role: "stone" | "liquid" | "fabric" }> = [
  { id: "turf", top: 3.6, bottom: 3.45, hex: 0x6f9a4a, role: "fabric" },
  { id: "topsoil", top: 3.45, bottom: 2.9, hex: 0x5e4128, role: "stone" },
  { id: "subsoil", top: 2.9, bottom: 2.3, hex: 0x9c7348, role: "stone" },
  { id: "clay", top: 2.3, bottom: 1.7, hex: 0xc08a52, role: "stone" },
  { id: "rock", top: 1.7, bottom: 0.95, hex: 0x8d8a86, role: "stone" },
  { id: "groundwater", top: 0.95, bottom: 0.55, hex: 0x3b82c4, role: "liquid" },
  { id: "bedrock", top: 0.55, bottom: -0.3, hex: 0x4b4f58, role: "stone" },
];

/** The cut face: the wall of earth behind the stage, facing the usual cameras. */
export const CROSS_SECTION_FACE_Z = -4.6;
const FACE_WIDTH = 40;
const SURFACE_Y = 3.6;
const BLOCK_BACK_Z = -44;

/** Where nothing may stand or look through: the block of earth behind the cut. */
export function crossSectionBlockBox(): THREE.Box3 {
  return new THREE.Box3(new THREE.Vector3(-FACE_WIDTH / 2, 0, BLOCK_BACK_Z), new THREE.Vector3(FACE_WIDTH / 2, SURFACE_Y, CROSS_SECTION_FACE_Z));
}

/**
 * The earth cut open: the stage is the floor of a dig, and behind it stands the cut face of the
 * ground, its layers, roots, stones, water and a pipe shown like a diagram. Grass and bushes on top.
 */
export function buildCrossSection(ctx: WorldBuildContext): void {
  const { root, stylePack, styleParams, pool } = ctx;
  const rnd = mulberry(ctx.seed ^ 0xc0a55);
  const depth = CROSS_SECTION_FACE_Z - BLOCK_BACK_Z;
  const centerZ = (CROSS_SECTION_FACE_Z + BLOCK_BACK_Z) / 2;
  for (const layer of CROSS_SECTION_LAYERS) {
    const h = layer.top - layer.bottom;
    const mat = pool.track(stylePack.createMaterial(layer.role, { tintHex: layer.hex }, styleParams));
    const slab = new THREE.Mesh(pool.track(new THREE.BoxGeometry(FACE_WIDTH, h, depth)), mat);
    slab.position.set(0, layer.bottom + h / 2, centerZ);
    slab.receiveShadow = true;
    slab.castShadow = layer.id === "turf";
    root.add(slab);
  }
  // The dig floor in front of the face, and the ground beyond the dig's sides.
  const floor = new THREE.Mesh(pool.track(new THREE.BoxGeometry(FACE_WIDTH, 0.3, 40)), pool.track(stylePack.createMaterial("stone", { tintHex: 0xb39270 }, styleParams)));
  floor.position.set(0, -0.15, CROSS_SECTION_FACE_Z + 20);
  floor.receiveShadow = true;
  root.add(floor);
  // A dark seam between layers, so the cut reads as a diagram.
  const seamMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x2b211a }, styleParams));
  for (const layer of CROSS_SECTION_LAYERS.slice(1)) {
    const seam = new THREE.Mesh(pool.track(new THREE.BoxGeometry(FACE_WIDTH, 0.045, 0.04)), seamMat);
    seam.position.set(0, layer.top, CROSS_SECTION_FACE_Z + 0.02);
    root.add(seam);
  }
  // Stones half-set into the face, bigger and more of them deeper down.
  const stones: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 80; i += 1) {
    const y = 0.6 + rnd() * 2.7;
    const s = 0.07 + rnd() * (y < 1.7 ? 0.24 : 0.14);
    stones.push({ p: new THREE.Vector3((rnd() - 0.5) * (FACE_WIDTH - 2), y, CROSS_SECTION_FACE_Z + s * 0.4), r: new THREE.Euler(rnd(), rnd(), rnd()), s: new THREE.Vector3(s * 1.4, s, s), color: [0x9ca3af, 0x78716c, 0xb8a58c][i % 3] });
  }
  root.add(instanced(pool.track(new THREE.IcosahedronGeometry(1, 1)), pool.track(stylePack.createMaterial("stone", { tintHex: 0xffffff }, styleParams)), stones));
  // Roots reaching down from the turf along the face.
  const roots: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 30; i += 1) {
    const x = (rnd() - 0.5) * (FACE_WIDTH - 4);
    const len = 0.4 + rnd() * 1.1;
    const tilt = (rnd() - 0.5) * 0.8;
    roots.push({ p: new THREE.Vector3(x + Math.sin(tilt) * len * 0.5, 3.45 - len / 2, CROSS_SECTION_FACE_Z + 0.05), r: new THREE.Euler(0, 0, tilt), s: new THREE.Vector3(0.04 + rnd() * 0.04, len, 0.04) });
  }
  const rootMesh = instanced(pool.track(new THREE.CylinderGeometry(0.4, 1, 1, 5)), pool.track(stylePack.createMaterial("wood", { tintHex: 0xd9c09a }, styleParams)), roots);
  rootMesh.castShadow = false;
  root.add(rootMesh);
  // A pipe crossing the cut, the way a town's ground looks when opened.
  const pipe = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(0.18, 0.18, FACE_WIDTH, 20)), pool.track(stylePack.createMaterial("metal", { tintHex: 0x64748b }, styleParams)));
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0, 2.62, CROSS_SECTION_FACE_Z + 0.05);
  root.add(pipe);

  // Bushes and trees on the surface above the cut.
  const bushes: Parameters<typeof instanced>[2] = [];
  for (let i = 0; i < 22; i += 1) {
    const s = 0.7 + rnd() * 1.1;
    bushes.push({ p: new THREE.Vector3((rnd() - 0.5) * (FACE_WIDTH - 6), SURFACE_Y + s * 0.6, CROSS_SECTION_FACE_Z - 3 - rnd() * 28), r: new THREE.Euler(0, rnd() * 6, 0), s: new THREE.Vector3(s * 1.3, s, s * 1.2), color: [0x4d7c0f, 0x65a30d, 0x3f6212][i % 3] });
  }
  root.add(instanced(pool.track(new THREE.IcosahedronGeometry(1, 1)), pool.track(stylePack.createMaterial("fabric", { tintHex: 0xffffff }, styleParams)), bushes));
}
