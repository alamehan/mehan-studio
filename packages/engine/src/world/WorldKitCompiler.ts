import type { WorldKitV1 } from "@mehan-studio/schema";
import type { StylePackDefinition, StyleQualityTier } from "@mehan-studio/styles";
import * as THREE from "three";
import { getStylizedPbrTextures } from "../materials/StylizedPbrTextures.js";
import type { DisposablePool } from "../math/DeterministicRng.js";
import { buildInteriorDressing, interiorDressingObstacleBoxes } from "./InteriorDresser.js";
import {
  buildDiegeticSignboard3D,
  buildVolumetricGodRays,
  createPainterlyFoliageGeometry,
  getPainterlyFoliageTexture,
} from "./StorybookPrimitives.js";

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildInteriorCheckeredTexture(
  primaryHex: number,
  secondaryHex: number,
  pattern: "checkered" | "timber_planks" | "stone_tile",
  pool: DisposablePool,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const pCss = `#${(primaryHex & 0xffffff).toString(16).padStart(6, "0")}`;
  const sCss = `#${(secondaryHex & 0xffffff).toString(16).padStart(6, "0")}`;

  // Deterministic per-pixel-block variation: real floors are never one flat tone.
  const vary = (i: number) => {
    const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  if (pattern === "checkered") {
    const cell = size / 4;
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? pCss : sCss;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  } else if (pattern === "timber_planks") {
    // Staggered planks, each a slightly different tone, with grain streaks and dark seams.
    const base = new THREE.Color(primaryHex);
    for (let row = 0; row < 8; row += 1) {
      const y = row * 32;
      const offset = vary(row) * 160;
      for (let k = -1; k < 3; k += 1) {
        const x0 = offset + k * 160;
        const c = base.clone().multiplyScalar(0.86 + vary(row * 7 + k + 3) * 0.26);
        ctx.fillStyle = `#${c.getHexString()}`;
        ctx.fillRect(x0, y, 160, 32);
        ctx.fillStyle = sCss;
        ctx.fillRect(x0, y, 2, 32);
        ctx.globalAlpha = 0.12;
        for (let g = 0; g < 5; g += 1) ctx.fillRect(x0 + 4, y + 4 + vary(row * 31 + k * 5 + g) * 24, 150, 1);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = sCss;
      ctx.fillRect(0, y, size, 2);
    }
  } else {
    const base = new THREE.Color(primaryHex);
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        const c = base.clone().multiplyScalar(0.9 + vary(x * 3 + y) * 0.18);
        ctx.fillStyle = `#${c.getHexString()}`;
        ctx.fillRect(x, y, 64, 64);
      }
    }
    ctx.strokeStyle = sCss;
    ctx.lineWidth = 4;
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        ctx.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
  }

  const tex = pool.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildStripedWallpaperTexture(
  primaryHex: number,
  secondaryHex: number,
  pool: DisposablePool,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = `#${(primaryHex & 0xffffff).toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = `#${(secondaryHex & 0xffffff).toString(16).padStart(6, "0")}`;
  for (let x = 0; x < size; x += 32) {
    ctx.fillRect(x, 0, 14, size);
  }
  const tex = pool.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.needsUpdate = true;
  return tex;
}

export interface CompiledWorldKitResult {
  group: THREE.Group;
  wallBoxes: THREE.Box3[];
  updateHooks: Array<(timeSec: number) => void>;
}

/**
 * Compiles a declarative `WorldKitV1` (`02-world-kit.json`) JSON specification into a complete,
 * reference-grade 3D miniature world:
 * - Sculpted undulating meadow/ridge terrain automatically flattened/elevated cleanly beneath 3D S-Curve splines
 * - 3D S-Curve climbing railways & roads with pitched sleepers, twin curved rails, gravel ballast & fallen autumn leaves
 * - Painterly radial-normal foliage clouds (zero low-poly triangles!) with gentle wind sway
 * - Storybook architecture (`station_shelter`, `stone_cottage`, `wooden_fence`, `timber_bridge`, `water_tank`, `lamp_post`)
 * - Optional indoor room finish (checkered floor, striped wallpaper, timber wainscoting, window sunbeam)
 * - Diegetic 3D signboards (`"SAND CREEK"`) & volumetric God-Rays!
 */
/** Collision boxes of an interior finish's back, left and right walls (the front stays open). */
/** Plaster (soft mottling) or vertical wood boards: walls with the surface detail real walls have. */
function buildWallFinishTexture(
  primaryHex: number,
  secondaryHex: number,
  pattern: "plaster" | "wood_panel",
  pool: DisposablePool,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const vary = (i: number) => {
    const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const base = new THREE.Color(primaryHex);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);
  if (pattern === "plaster") {
    for (let i = 0; i < 900; i += 1) {
      const c = base.clone().multiplyScalar(0.9 + vary(i) * 0.2);
      ctx.fillStyle = `#${c.getHexString()}`;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(vary(i + 1000) * size, vary(i + 2000) * size, 4 + vary(i + 3000) * 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    const sec = `#${new THREE.Color(secondaryHex).getHexString()}`;
    for (let x = 0; x < size; x += 32) {
      const c = base.clone().multiplyScalar(0.88 + vary(x) * 0.24);
      ctx.fillStyle = `#${c.getHexString()}`;
      ctx.fillRect(x, 0, 32, size);
      ctx.fillStyle = sec;
      ctx.fillRect(x, 0, 2, size);
      ctx.globalAlpha = 0.1;
      for (let g = 0; g < 4; g += 1) ctx.fillRect(x + 4 + vary(x + g) * 24, 0, 1, size);
      ctx.globalAlpha = 1;
    }
  }
  const tex = pool.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(pattern === "plaster" ? 3 : 6, pattern === "plaster" ? 1.5 : 1);
  tex.anisotropy = 4;
  return tex;
}

/**
 * The kit room's walls. A furnished room (`closedFront`) also has its fourth wall, so a camera
 * turning around inside it sees the room, never the void past an open set.
 */
export function interiorFinishWallBoxes(roomSize: readonly [number, number, number], closedFront = false): THREE.Box3[] {
  const [rw, rh, rd] = roomSize;
  const t = 0.11;
  const front = closedFront
    ? [new THREE.Box3(new THREE.Vector3(-rw / 2 - t, 0, rd / 2 - t), new THREE.Vector3(rw / 2 + t, rh, rd / 2 + t))]
    : [];
  return [
    ...front,
    new THREE.Box3(new THREE.Vector3(-rw / 2 - t, 0, -rd / 2 - t), new THREE.Vector3(rw / 2 + t, rh, -rd / 2 + t)),
    new THREE.Box3(new THREE.Vector3(-rw / 2 - t, 0, -rd / 2 - t), new THREE.Vector3(-rw / 2 + t, rh, rd / 2)),
    new THREE.Box3(new THREE.Vector3(rw / 2 - t, 0, -rd / 2 - t), new THREE.Vector3(rw / 2 + t, rh, rd / 2)),
  ];
}

function sampleGradeSplines(worldKit: WorldKitV1) {
  return worldKit.gradeSplines.map((sp) => {
    const pts = sp.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.35);
    const totalLen = Math.max(2, curve.getLength());
    const sampleCount = Math.min(240, Math.max(48, Math.ceil(totalLen * 1.4)));
    const samples: THREE.Vector3[] = [];
    for (let i = 0; i <= sampleCount; i += 1) {
      samples.push(curve.getPointAt(i / sampleCount));
    }
    return { spec: sp, curve, totalLen, samples };
  });
}

/** Ground where nothing grows (water, road lanes, piers), in the world's XZ plane. */
export interface FoliageAvoidZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FoliagePlan {
  trees: Array<{ x: number; z: number; sc: number; ci: number }>;
  bushes: Array<{ x: number; z: number; sc: number; ci: number }>;
  rocks: Array<{ x: number; z: number; sc: number; ry: number }>;
}

/**
 * Where the world kit's trees, bushes and rocks stand. Pure: the renderer and the camera (which
 * must not stand inside a tree or look through one) read the same plan.
 */
export function planWorldKitFoliage(
  worldKit: WorldKitV1,
  quality: StyleQualityTier = "ultra",
  avoid: readonly FoliageAvoidZone[] = [],
): FoliagePlan | null {
  const fol = worldKit.foliage;
  if (!fol?.enabled) return null;
  const splines = sampleGradeSplines(worldKit);
  const corridor = (x: number, z: number) => {
    let minDist = Infinity;
    let widthM = 2;
    for (const entry of splines) {
      for (const pt of entry.samples) {
        const d = Math.hypot(x - pt.x, z - pt.z);
        if (d < minDist) {
          minDist = d;
          widthM = entry.spec.widthM;
        }
      }
    }
    return { minDist, widthM };
  };
  const maxExtent = (worldKit.terrain?.sizeM ?? 140) * 0.42;
  const blocked = (x: number, z: number, margin: number) =>
    Math.hypot(x, z) < fol.clearRadiusM + margin ||
    avoid.some((a) => x > a.minX - margin && x < a.maxX + margin && z > a.minZ - margin && z < a.maxZ + margin) ||
    (splines.length > 0 && (() => {
      const c = corridor(x, z);
      return c.minDist < fol.minClearanceFromSplineM + c.widthM * 0.8;
    })());
  const trees: FoliagePlan["trees"] = [];
  {
    const rng = createMulberry32(fol.seed);
    const treeCount = fol.treeCount;
    for (let attempts = 0; attempts < treeCount * 6 && trees.length < treeCount; attempts += 1) {
      const x = (rng() - 0.5) * 2 * maxExtent;
      const z = (rng() - 0.5) * 2 * maxExtent;
      if (blocked(x, z, 1.2)) continue;
      trees.push({ x, z, sc: 0.82 + rng() * 0.82, ci: Math.floor(rng() * 5) });
    }
  }
  const scatter = (count: number, salt: number, extent: number, margin: number) => {
    const rng = createMulberry32(fol.seed * 31 + salt);
    const out: Array<{ x: number; z: number; a: number; b: number }> = [];
    for (let attempts = 0; attempts < count * 6 && out.length < count; attempts += 1) {
      // Denser near the clearing's edge, thinning out toward the horizon.
      const ang = rng() * Math.PI * 2;
      const r = fol.clearRadiusM + margin + Math.pow(rng(), 1.6) * extent;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const a = rng();
      const b = rng();
      if (blocked(x, z, margin)) continue;
      out.push({ x, z, a, b });
    }
    return out;
  };
  const bushes = scatter(fol.bushCount, 11, maxExtent * 0.6, 0.6).map((p) => ({
    x: p.x,
    z: p.z,
    sc: 0.55 + p.a * 0.75,
    ci: Math.floor(p.b * 5),
  }));
  const rocks = scatter(fol.rockCount, 23, maxExtent * 0.7, 0.8).map((p) => ({
    x: p.x,
    z: p.z,
    sc: 0.35 + Math.pow(p.a, 2) * 1.5,
    ry: p.b * Math.PI * 2,
  }));
  return { trees, bushes, rocks };
}

/** Boxes of the scatter the camera must keep out of and not look through. */
/**
 * The world kit's ground: distance to the nearest grade spline and the sculpted terrain height.
 * The compiler builds the terrain, trees, bushes and rocks on it; the camera's obstacle boxes
 * stand on the same ground, so a hillside tree is avoided where it is actually drawn.
 */
export function worldKitGround(
  worldKit: WorldKitV1,
  sampledSplines: ReturnType<typeof sampleGradeSplines> = sampleGradeSplines(worldKit),
): {
  querySplineCorridor: (x: number, z: number) => { minDist: number; splineY: number; widthM: number };
  heightAt: (x: number, z: number) => number;
} {
  const querySplineCorridor = (x: number, z: number): { minDist: number; splineY: number; widthM: number } => {
    let minDist = Infinity;
    let splineY = 0;
    let widthM = 2.0;
    for (const entry of sampledSplines) {
      for (let i = 0; i < entry.samples.length; i += 1) {
        const pt = entry.samples[i]!;
        const d = Math.hypot(x - pt.x, z - pt.z);
        if (d < minDist) {
          minDist = d;
          splineY = pt.y;
          widthM = entry.spec.widthM;
        }
      }
    }
    return { minDist, splineY, widthM };
  };
  const terrainSpec = worldKit.terrain;
  const heightAt = (x: number, z: number): number => {
    if (!terrainSpec) return 0;
    const freq = terrainSpec.hillFrequency;
    const amp = terrainSpec.hillAmplitudeM;
    const rawHill =
      Math.sin(x * freq + z * freq * 0.55) * amp * 0.55 +
      Math.cos(z * freq * 0.85 - x * freq * 0.4) * amp * 0.45 +
      amp * 0.35;

    if (sampledSplines.length > 0) {
      const { minDist, splineY, widthM } = querySplineCorridor(x, z);
      const flatBand = widthM * 1.15 + 1.4;
      const blendBand = flatBand + terrainSpec.valleyClearHalfWidthM + 7.5;
      if (minDist <= flatBand) {
        return splineY - 0.04;
      }
      if (minDist < blendBand) {
        const u = (minDist - flatBand) / (blendBand - flatBand);
        const s = u * u * (3 - 2 * u);
        return splineY - 0.04 + s * Math.max(0, rawHill);
      }
      return splineY + Math.max(0.2, rawHill);
    }

    const distCenter = Math.hypot(x, z);
    const clear = Math.min(1, Math.max(0, (distCenter - terrainSpec.valleyClearHalfWidthM) / 18));
    return clear * clear * Math.max(0, rawHill);
  };
  return { querySplineCorridor, heightAt };
}

/** Half footprint (metres, unscaled) and height of each architecture piece. */
const STRUCTURE_EXTENT: Record<WorldKitV1["structures"][number]["kind"], { half: number; height: number }> = {
  station_shelter: { half: 3.9, height: 3.2 },
  stone_cottage: { half: 2.6, height: 4.4 },
  wooden_fence: { half: 2.45, height: 1.0 },
  timber_bridge: { half: 3.2, height: 1.6 },
  water_tank: { half: 1.35, height: 4.9 },
  lamp_post: { half: 0.3, height: 3.0 },
};

/** The kit's buildings, fences and posts: the camera must not stand in or look through them. */
export function worldKitStructureBoxes(worldKit: WorldKitV1): THREE.Box3[] {
  return worldKit.structures.map((st) => {
    const e = STRUCTURE_EXTENT[st.kind];
    const h = e.half * st.scale;
    return new THREE.Box3(
      new THREE.Vector3(st.position[0] - h, st.position[1], st.position[2] - h),
      new THREE.Vector3(st.position[0] + h, st.position[1] + e.height * st.scale, st.position[2] + h),
    );
  });
}

export function worldKitFoliageObstacleBoxes(worldKit: WorldKitV1, avoid: readonly FoliageAvoidZone[] = []): THREE.Box3[] {
  const plan = planWorldKitFoliage(worldKit, "ultra", avoid);
  if (!plan) return [];
  const { heightAt } = worldKitGround(worldKit);
  const conifer = worldKit.foliage?.palette === "alpine_pine";
  // Broadleaf canopy: five puffs reaching 0.82 + 1.08 sideways and 3.82 + 0.92 up; pine: a 1.25 m cone
  // whose top tier ends at 3.9 + 0.6.
  const treeHalf = conifer ? 1.3 : 1.9;
  const treeTop = conifer ? 4.5 : 4.8;
  const out: THREE.Box3[] = [];
  for (const t of plan.trees) {
    const y = heightAt(t.x, t.z);
    const r = treeHalf * t.sc;
    out.push(new THREE.Box3(new THREE.Vector3(t.x - r, y, t.z - r), new THREE.Vector3(t.x + r, y + treeTop * t.sc, t.z + r)));
  }
  for (const b of plan.bushes) {
    const y = heightAt(b.x, b.z);
    const r = 0.75 * b.sc;
    out.push(new THREE.Box3(new THREE.Vector3(b.x - r, y, b.z - r), new THREE.Vector3(b.x + r, y + 0.85 * b.sc, b.z + r)));
  }
  for (const k of plan.rocks) {
    const y = heightAt(k.x, k.z);
    const r = 0.85 * k.sc;
    out.push(new THREE.Box3(new THREE.Vector3(k.x - r, y, k.z - r), new THREE.Vector3(k.x + r, y + 1.0 * k.sc, k.z + r)));
  }
  return out;
}

export function compileWorldKitToGroup(options: {
  worldKit: WorldKitV1;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  quality: StyleQualityTier;
  pool: DisposablePool;
  /** Ground of the base builder where nothing may grow (water, road lanes, piers). */
  foliageAvoid?: readonly FoliageAvoidZone[];
}): CompiledWorldKitResult {
  const { worldKit, stylePack, styleParams, quality, pool } = options;
  const group = new THREE.Group();
  group.name = `world-kit-${worldKit.worldId}`;
  const wallBoxes: THREE.Box3[] = [];
  const updateHooks: Array<(timeSec: number) => void> = [];

  // Pre-build 3D CatmullRomCurves for all declared `gradeSplines`
  const sampledSplines = sampleGradeSplines(worldKit);

  // Distance to the nearest grade spline and the sculpted ground height (shared with the camera's obstacles).
  const { querySplineCorridor, heightAt: evalTerrainHeight } = worldKitGround(worldKit, sampledSplines);

  // 1. Optional Interior Room Finish (e.g. reference-short Nobel Lab checkered floor + striped wallpaper + doorway!)
  if (worldKit.interiorFinish?.enabled) {
    const inf = worldKit.interiorFinish;
    const [rw, rh, rd] = inf.roomSize;
    const floorTex = buildInteriorCheckeredTexture(
      inf.floorPrimaryHex,
      inf.floorSecondaryHex,
      inf.floorPattern,
      pool,
    );
    const floorMat = pool.track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        color: floorTex ? 0xffffff : inf.floorPrimaryHex,
        roughness: 0.42,
        metalness: 0.04,
      }),
    );
    const floorMesh = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(rw, rd)), floorMat);
    floorMesh.rotation.x = -Math.PI * 0.5;
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    const wallTex =
      inf.wallPattern === "striped_wallpaper"
        ? buildStripedWallpaperTexture(inf.wallPrimaryHex, inf.wallSecondaryHex, pool)
        : buildWallFinishTexture(inf.wallPrimaryHex, inf.wallSecondaryHex, inf.wallPattern, pool);
    const wallMat = pool.track(
      new THREE.MeshStandardMaterial({
        map: wallTex,
        color: wallTex ? 0xffffff : inf.wallPrimaryHex,
        roughness: 0.78,
        metalness: 0.02,
      }),
    );
    const wainscotMat = pool.track(
      new THREE.MeshStandardMaterial({
        color: inf.wainscotHex,
        roughness: 0.65,
        metalness: 0.05,
      }),
    );

    const backWall = new THREE.Mesh(pool.track(new THREE.BoxGeometry(rw, rh, 0.22)), wallMat);
    backWall.position.set(0, rh * 0.5, -rd * 0.5);
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.22, rh, rd)), wallMat);
    leftWall.position.set(-rw * 0.5, rh * 0.5, 0);
    leftWall.receiveShadow = true;
    const rightWall = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.22, rh, rd)), wallMat);
    rightWall.position.set(rw * 0.5, rh * 0.5, 0);
    rightWall.receiveShadow = true;

    const wainscotBack = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(rw - 0.1, 1.05, 0.26)),
      wainscotMat,
    );
    wainscotBack.position.set(0, 0.525, -rd * 0.5 + 0.02);
    const wainscotLeft = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.26, 1.05, rd - 0.1)),
      wainscotMat,
    );
    wainscotLeft.position.set(-rw * 0.5 + 0.02, 0.525, 0);
    group.add(backWall, leftWall, rightWall, wainscotBack, wainscotLeft);
    const closedFront = Boolean(inf.roomType);
    if (closedFront) {
      const frontWall = new THREE.Mesh(pool.track(new THREE.BoxGeometry(rw, rh, 0.22)), wallMat);
      frontWall.position.set(0, rh * 0.5, rd * 0.5);
      frontWall.receiveShadow = true;
      const wainscotFront = new THREE.Mesh(pool.track(new THREE.BoxGeometry(rw - 0.1, 1.05, 0.26)), wainscotMat);
      wainscotFront.position.set(0, 0.525, rd * 0.5 - 0.02);
      const wainscotRight = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.26, 1.05, rd - 0.1)), wainscotMat);
      wainscotRight.position.set(rw * 0.5 - 0.02, 0.525, 0);
      group.add(frontWall, wainscotFront, wainscotRight);
    }
    wallBoxes.push(...interiorFinishWallBoxes(inf.roomSize, closedFront));

    // Set Dresser: the furniture this kind of room has, along its walls.
    const daylight = worldKit.timeOfDay01 > 0.22 && worldKit.timeOfDay01 < 0.78 && worldKit.lightMood !== "practical_night";
    const dressed = buildInteriorDressing(inf, pool, { quality: "ultra", daylight });
    if (dressed) {
      group.add(dressed.group);
      wallBoxes.push(...interiorDressingObstacleBoxes(inf));
    }

    if (inf.windowSunbeam) {
      const sunbeam = buildVolumetricGodRays(
        {
          enabled: true,
          intensity: 0.5,
          colorHex: 0xfff3c4,
          origin: [-rw * 0.45, rh * 0.78, -rd * 0.1],
          target: [rw * 0.15, 0.2, rd * 0.12],
          beamCount: 2,
        },
        pool,
        // Sunlight through a window is a near-parallel shaft about the window's width, not a cone
        // that floods the room with haze.
        { top: 0.42, bottom: 0.6 },
      );
      group.add(sunbeam);
    }
  }

  // 2. Sculpted Storybook Terrain (`terrain`) seamlessly embracing 3D S-Curve climbing tracks!
  const terrainSpec = worldKit.terrain;

  if (terrainSpec) {
    const segs = 76;
    const tGeo = pool.track(
      new THREE.PlaneGeometry(terrainSpec.sizeM, terrainSpec.sizeM, segs, segs),
    );
    tGeo.rotateX(-Math.PI * 0.5);
    const pos = tGeo.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    const meadowCol = new THREE.Color(terrainSpec.meadowHex);
    const ridgeCol = new THREE.Color(terrainSpec.ridgeHex);
    const soilCol = new THREE.Color(terrainSpec.soilHex);
    const snowCol = terrainSpec.snowCapHex ? new THREE.Color(terrainSpec.snowCapHex) : null;
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = evalTerrainHeight(vx, vz);
      pos.setY(i, vy);

      const corridor = sampledSplines.length > 0 ? querySplineCorridor(vx, vz) : null;
      const h01 = Math.max(0, Math.min(1, (vy + 0.5) / Math.max(3, terrainSpec.hillAmplitudeM + 2)));
      tmpCol.copy(meadowCol).lerp(ridgeCol, h01 * 0.85);
      if (corridor && corridor.minDist < corridor.widthM * 1.45 + 1.8) {
        const soilBlend = 1 - Math.max(0, (corridor.minDist - corridor.widthM * 0.7) / 2.6);
        tmpCol.lerp(soilCol, Math.max(0, Math.min(0.88, soilBlend)));
      }
      if (snowCol && vy > terrainSpec.hillAmplitudeM * 0.72) {
        const snowU = Math.min(1, (vy - terrainSpec.hillAmplitudeM * 0.72) / 3.5);
        tmpCol.lerp(snowCol, snowU);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    tGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    tGeo.computeVertexNormals();

    const grassMaps = getStylizedPbrTextures("meadow_grass");
    const tMat = pool.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: grassMaps?.map ?? null,
        bumpMap: grassMaps?.bumpMap ?? null,
        bumpScale: 0.045,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    const terrainMesh = new THREE.Mesh(tGeo, tMat);
    terrainMesh.name = "world-kit-terrain";
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);
  }

  // 3. 3D S-Curve Climbing Railways / Roads (`gradeSplines`) with Sleepers, Twin Curved Rails & Fallen Leaves!
  const timberMaps = getStylizedPbrTextures("wood_planks");
  const sleeperMat = pool.track(
    new THREE.MeshStandardMaterial({
      color: 0x5c3e26,
      map: timberMaps?.map ?? null,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  const railSteelMat = pool.track(
    new THREE.MeshStandardMaterial({
      color: 0xb8c3cf,
      roughness: 0.28,
      metalness: 0.82,
    }),
  );

  const upVec = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();

  for (const entry of sampledSplines) {
    const sp = entry.spec;
    const curve = entry.curve;
    const segCount = Math.min(220, Math.max(48, Math.ceil(entry.totalLen * 1.5)));

    // Ballast / Road ribbon mesh hugging the 3D S-curve smoothly
    const ribbonPos: number[] = [];
    const ribbonIdx: number[] = [];
    const halfW = sp.widthM * 0.82;
    for (let i = 0; i <= segCount; i += 1) {
      const u = i / segCount;
      const pt = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
      const lOuter = pt.clone().addScaledVector(right, -halfW * 1.25).add(new THREE.Vector3(0, -0.18, 0));
      const lTop = pt.clone().addScaledVector(right, -halfW * 0.72).add(new THREE.Vector3(0, 0.01, 0));
      const rTop = pt.clone().addScaledVector(right, halfW * 0.72).add(new THREE.Vector3(0, 0.01, 0));
      const rOuter = pt.clone().addScaledVector(right, halfW * 1.25).add(new THREE.Vector3(0, -0.18, 0));
      ribbonPos.push(
        lOuter.x, lOuter.y, lOuter.z,
        lTop.x, lTop.y, lTop.z,
        rTop.x, rTop.y, rTop.z,
        rOuter.x, rOuter.y, rOuter.z,
      );
      if (i < segCount) {
        const b = i * 4;
        const n = (i + 1) * 4;
        for (let strip = 0; strip < 3; strip += 1) {
          ribbonIdx.push(b + strip, n + strip, b + strip + 1);
          ribbonIdx.push(b + strip + 1, n + strip, n + strip + 1);
        }
      }
    }
    const ballastGeo = pool.track(new THREE.BufferGeometry());
    ballastGeo.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
    ballastGeo.setIndex(ribbonIdx);
    ballastGeo.computeVertexNormals();
    const ballastMat = pool.track(
      new THREE.MeshStandardMaterial({
        color: sp.kind === "rail" ? sp.ballastHex : sp.surfaceHex,
        roughness: 0.92,
        metalness: 0.04,
      }),
    );
    const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
    ballastMesh.receiveShadow = true;
    group.add(ballastMesh);

    if (sp.kind === "rail") {
      // Instanced wooden sleepers oriented cleanly to 3D tangent + climbing slope!
      const sleeperCount = Math.min(260, Math.max(12, Math.floor(entry.totalLen / sp.sleeperSpacingM)));
      const sleeperGeo = pool.track(new THREE.BoxGeometry(sp.widthM * 1.18, 0.085, 0.21));
      const sleepersInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
      sleepersInst.receiveShadow = true;
      sleepersInst.castShadow = true;
      pool.track({ dispose: () => sleepersInst.dispose() });

      const leftRailPts: THREE.Vector3[] = [];
      const rightRailPts: THREE.Vector3[] = [];
      const gaugeHalf = Math.min(0.76, sp.widthM * 0.42);
      const lookMat = new THREE.Matrix4();

      for (let i = 0; i < sleeperCount; i += 1) {
        const u = i / Math.max(1, sleeperCount - 1);
        const pt = curve.getPointAt(u);
        const tan = curve.getTangentAt(u).normalize();
        const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
        const localUp = new THREE.Vector3().crossVectors(right, tan).normalize();

        lookMat.makeBasis(right, localUp, tan);
        dummy.position.set(pt.x, pt.y + 0.04, pt.z);
        dummy.quaternion.setFromRotationMatrix(lookMat);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sleepersInst.setMatrixAt(i, dummy.matrix);

        if (i % 2 === 0 || i === sleeperCount - 1) {
          leftRailPts.push(pt.clone().addScaledVector(right, -gaugeHalf).addScaledVector(localUp, 0.1));
          rightRailPts.push(pt.clone().addScaledVector(right, gaugeHalf).addScaledVector(localUp, 0.1));
        }
      }
      sleepersInst.instanceMatrix.needsUpdate = true;
      group.add(sleepersInst);

      // Twin continuous curved steel rails (`TubeGeometry` following the exact 3D S-curve grade!)
      const railSegs = Math.min(180, Math.max(36, Math.ceil(entry.totalLen * 1.3)));
      for (const rPts of [leftRailPts, rightRailPts]) {
        const rCurve = new THREE.CatmullRomCurve3(rPts);
        const railGeo = pool.track(new THREE.TubeGeometry(rCurve, railSegs, 0.044, 6, false));
        const railMesh = new THREE.Mesh(railGeo, railSteelMat);
        railMesh.castShadow = true;
        railMesh.receiveShadow = true;
        group.add(railMesh);
      }

      // Optional scattered wet autumn leaves over rail ties (reference-short slippery rail storytelling!)
      if (sp.fallenLeaves) {
        const leafCount = 210;
        const leafGeo = pool.track(new THREE.CircleGeometry(0.11, 5));
        leafGeo.rotateX(-Math.PI * 0.5);
        const leafMat = pool.track(
          new THREE.MeshStandardMaterial({
            color: 0xc97b28,
            roughness: 0.72,
            metalness: 0.02,
            side: THREE.DoubleSide,
          }),
        );
        const leavesInst = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
        pool.track({ dispose: () => leavesInst.dispose() });
        const lrng = createMulberry32(7331);
        for (let i = 0; i < leafCount; i += 1) {
          const u = lrng();
          const pt = curve.getPointAt(u);
          const tan = curve.getTangentAt(u).normalize();
          const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
          const off = (lrng() - 0.5) * (sp.widthM * 1.4);
          dummy.position.set(pt.x + right.x * off, pt.y + 0.095, pt.z + right.z * off);
          dummy.rotation.set(0, lrng() * Math.PI * 2, 0);
          const sc = 0.65 + lrng() * 0.9;
          dummy.scale.set(sc, 1, sc * 0.7);
          dummy.updateMatrix();
          leavesInst.setMatrixAt(i, dummy.matrix);
        }
        leavesInst.instanceMatrix.needsUpdate = true;
        group.add(leavesInst);
      }
    }
  }

  // 4. Painterly Radial-Normal Foliage Scatter (Zero Low-Poly Facets + Wind Sway!)
  const foliagePlan = planWorldKitFoliage(worldKit, quality, options.foliageAvoid ?? []);
  if (worldKit.foliage?.enabled && foliagePlan) {
    const fol = worldKit.foliage;
    const palettes: Record<typeof fol.palette, readonly number[]> = {
      meadow_olive: [0x587638, 0x6f8d41, 0x8aa149, 0x3f5e34, 0x9e7d36],
      autumn_amber: [0xb44f28, 0xcf7c27, 0xd8a336, 0x5c7b3b, 0x3d5c37],
      alpine_pine: [0x2b4e3e, 0x3b634e, 0x4f7458, 0x223e33, 0x6d8864],
      coastal_sage: [0x547359, 0x6f8c6c, 0x8fa37c, 0x3f5a4a, 0xa89b6e],
    };
    const paletteHexes = palettes[fol.palette];
    const leafTex = getPainterlyFoliageTexture();
    const foliageMats = paletteHexes.map((hex) =>
      pool.track(
        new THREE.MeshStandardMaterial({
          color: hex,
          map: leafTex,
          roughness: 0.88,
          metalness: 0.02,
        }),
      ),
    );
    const trunkMat = pool.track(
      new THREE.MeshStandardMaterial({
        color: 0x563925,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );
    const trunkGeo = pool.track(new THREE.CylinderGeometry(0.15, 0.27, 2.25, 10));
    const puffGeo = createPainterlyFoliageGeometry(pool, 1.0);

    const trees = foliagePlan.trees.map((t) => ({ ...t, y: evalTerrainHeight(t.x, t.z), ci: t.ci % foliageMats.length }));
    const conifer = fol.palette === "alpine_pine";

    // Bushes (canopy puffs at ground level) and rocks, with a snow cap when it snows.
    if (foliagePlan.bushes.length > 0) {
      const bushGeo = createPainterlyFoliageGeometry(pool, 1.0);
      const byCol: Array<typeof foliagePlan.bushes> = foliageMats.map(() => []);
      for (const b of foliagePlan.bushes) byCol[b.ci % foliageMats.length]!.push(b);
      byCol.forEach((list, ci) => {
        if (list.length === 0) return;
        const inst = new THREE.InstancedMesh(bushGeo, fol.snowCover ? pool.track(new THREE.MeshStandardMaterial({ color: 0xe9eef2, roughness: 0.9 })) : foliageMats[ci]!, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        list.forEach((b, k) => {
          dummy.position.set(b.x, evalTerrainHeight(b.x, b.z) + 0.32 * b.sc, b.z);
          dummy.rotation.set(0, k * 1.7, 0);
          dummy.scale.set(0.7 * b.sc, 0.5 * b.sc, 0.7 * b.sc);
          dummy.updateMatrix();
          inst.setMatrixAt(k, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      });
    }
    if (foliagePlan.rocks.length > 0) {
      const rockGeo = pool.track(new THREE.DodecahedronGeometry(0.6, 0));
      const rockMat = pool.track(new THREE.MeshStandardMaterial({ color: 0x7b7a74, roughness: 0.92, flatShading: true }));
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, foliagePlan.rocks.length);
      rockInst.castShadow = true;
      rockInst.receiveShadow = true;
      const capInst = fol.snowCover
        ? new THREE.InstancedMesh(rockGeo, pool.track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85, flatShading: true })), foliagePlan.rocks.length)
        : null;
      foliagePlan.rocks.forEach((k, i) => {
        const y = evalTerrainHeight(k.x, k.z);
        dummy.position.set(k.x, y + 0.22 * k.sc, k.z);
        dummy.rotation.set(0.3 * Math.sin(k.ry), k.ry, 0.2 * Math.cos(k.ry));
        dummy.scale.set(1.25 * k.sc, 0.8 * k.sc, 1.0 * k.sc);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
        if (capInst) {
          dummy.position.set(k.x, y + 0.42 * k.sc, k.z);
          dummy.scale.set(1.12 * k.sc, 0.42 * k.sc, 0.9 * k.sc);
          dummy.updateMatrix();
          capInst.setMatrixAt(i, dummy.matrix);
        }
      });
      rockInst.instanceMatrix.needsUpdate = true;
      group.add(rockInst);
      if (capInst) {
        capInst.instanceMatrix.needsUpdate = true;
        capInst.receiveShadow = true;
        group.add(capInst);
      }
    }

    if (trees.length > 0 && conifer) {
      // Conifers: a trunk and three stacked cones (snow-dusted tips when it snows).
      const trunkC = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
      trunkC.castShadow = true;
      const coneGeo = pool.track(new THREE.ConeGeometry(1.25, 2.2, 9));
      const tiers = [
        { y: 2.0, s: 1.0 },
        { y: 3.0, s: 0.78 },
        { y: 3.9, s: 0.55 },
      ];
      const coneInst = foliageMats.map((m) => ({ m, list: [] as THREE.Matrix4[] }));
      trees.forEach((t, i) => {
        dummy.position.set(t.x, t.y + 1.05 * t.sc, t.z);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.set(t.sc, t.sc, t.sc);
        dummy.updateMatrix();
        trunkC.setMatrixAt(i, dummy.matrix);
        for (const tier of tiers) {
          dummy.position.set(t.x, t.y + tier.y * t.sc, t.z);
          dummy.scale.set(tier.s * t.sc, tier.s * t.sc, tier.s * t.sc);
          dummy.updateMatrix();
          coneInst[t.ci]!.list.push(dummy.matrix.clone());
        }
      });
      trunkC.instanceMatrix.needsUpdate = true;
      group.add(trunkC);
      for (const { m, list } of coneInst) {
        if (list.length === 0) continue;
        const inst = new THREE.InstancedMesh(coneGeo, fol.snowCover ? pool.track(new THREE.MeshStandardMaterial({ color: (m as THREE.MeshStandardMaterial).color.clone().lerp(new THREE.Color(0xe2e8f0), 0.35), roughness: 0.85 })) : m, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        list.forEach((mx, k) => inst.setMatrixAt(k, mx));
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      }
    }

    if (trees.length > 0 && !conifer) {
      const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
      trunksInst.castShadow = true;
      trunksInst.receiveShadow = true;
      pool.track({ dispose: () => trunksInst.dispose() });

      const puffsByCol: Array<Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>> =
        foliageMats.map(() => []);

      for (let i = 0; i < trees.length; i += 1) {
        const t = trees[i]!;
        dummy.position.set(t.x, t.y + 1.05 * t.sc, t.z);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.set(t.sc, t.sc, t.sc);
        dummy.updateMatrix();
        trunksInst.setMatrixAt(i, dummy.matrix);

        const cluster = puffsByCol[t.ci]!;
        const offsets = [
          [0, 2.9, 0, 1.42, 1.26, 1.38],
          [-0.82, 2.34, 0.34, 1.05, 0.9, 1.02],
          [0.78, 2.38, -0.32, 1.08, 0.92, 1.04],
          [0.14, 2.46, 0.74, 0.98, 0.86, 0.96],
          [-0.18, 3.82, -0.06, 0.92, 0.84, 0.92],
        ] as const;
        for (let k = 0; k < offsets.length; k += 1) {
          const [ox, oy, oz, sx, sy, sz] = offsets[k]!;
          cluster.push({
            x: t.x + ox * t.sc,
            y: t.y + oy * t.sc,
            z: t.z + oz * t.sc,
            sx: sx * t.sc,
            sy: sy * t.sc,
            sz: sz * t.sc,
            ry: i * 0.9 + k * 0.7,
          });
        }
      }
      trunksInst.instanceMatrix.needsUpdate = true;
      group.add(trunksInst);

      const canopyGroup = new THREE.Group();
      canopyGroup.name = "world-kit-painterly-canopies";
      for (let ci = 0; ci < foliageMats.length; ci += 1) {
        const list = puffsByCol[ci]!;
        if (list.length === 0) continue;
        const inst = new THREE.InstancedMesh(puffGeo, foliageMats[ci]!, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        pool.track({ dispose: () => inst.dispose() });
        for (let k = 0; k < list.length; k += 1) {
          const p = list[k]!;
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.ry, 0);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.updateMatrix();
          inst.setMatrixAt(k, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        canopyGroup.add(inst);
      }
      group.add(canopyGroup);
      updateHooks.push((timeSec) => {
        canopyGroup.position.x = Math.sin(timeSec * 1.25) * 0.045;
        canopyGroup.rotation.z = Math.sin(timeSec * 1.25 + 0.6) * 0.0035;
      });
    }
  }

  // 5. Storybook Architecture Set Pieces (`structures[]`)
  for (const st of worldKit.structures) {
    const sg = new THREE.Group();
    sg.name = `world-structure-${st.id}`;
    const baseY = st.position[1] === 0 && terrainSpec ? evalTerrainHeight(st.position[0], st.position[2]) : st.position[1];
    sg.position.set(st.position[0], baseY, st.position[2]);
    sg.rotation.y = THREE.MathUtils.degToRad(st.yawDeg);
    sg.scale.setScalar(st.scale);

    const wallMat = pool.track(
      stylePack.createMaterial("wood", { tintHex: st.primaryHex ?? 0x8f613d }, styleParams),
    );
    const roofMat = pool.track(
      stylePack.createMaterial("stone", { tintHex: st.roofHex ?? 0x3b444f }, styleParams),
    );
    const trimMat = pool.track(
      stylePack.createMaterial("paper", { tintHex: 0xebe2d0 }, styleParams),
    );

    if (st.kind === "station_shelter") {
      const deck = new THREE.Mesh(pool.track(new THREE.BoxGeometry(3.4, 0.38, 7.6)), wallMat);
      deck.position.set(0, 0.19, 0);
      deck.receiveShadow = true;
      const body = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.5, 2.35, 5.4)), wallMat);
      body.position.set(-0.35, 1.55, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(pool.track(new THREE.BoxGeometry(3.8, 0.22, 6.8)), roofMat);
      roof.position.set(0.05, 2.92, 0);
      roof.rotation.z = -0.14;
      roof.castShadow = true;
      const win = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.12, 0.92, 1.65)),
        pool.track(
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.72,
            roughness: 0.25,
          }),
        ),
      );
      win.position.set(0.91, 1.72, 0);
      sg.add(deck, body, roof, win);
    } else if (st.kind === "stone_cottage") {
      const body = new THREE.Mesh(pool.track(new THREE.BoxGeometry(3.6, 2.6, 4.4)), wallMat);
      body.position.set(0, 1.3, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      const gable = new THREE.Mesh(pool.track(new THREE.ConeGeometry(3.25, 1.7, 4)), roofMat);
      gable.position.set(0, 3.45, 0);
      gable.rotation.y = Math.PI * 0.25;
      gable.castShadow = true;
      const chimney = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.55, 1.5, 0.55)), roofMat);
      chimney.position.set(1.0, 3.4, -0.8);
      sg.add(body, gable, chimney);
    } else if (st.kind === "water_tank") {
      const tank = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(1.15, 1.15, 1.8, 18)), wallMat);
      tank.position.set(0, 3.1, 0);
      tank.castShadow = true;
      const cap = new THREE.Mesh(pool.track(new THREE.ConeGeometry(1.3, 0.85, 18)), roofMat);
      cap.position.set(0, 4.4, 0);
      const legGeo = pool.track(new THREE.BoxGeometry(0.18, 2.2, 0.18));
      for (const sx of [-0.72, 0.72]) {
        for (const sz of [-0.72, 0.72]) {
          const leg = new THREE.Mesh(legGeo, wallMat);
          leg.position.set(sx, 1.1, sz);
          leg.castShadow = true;
          sg.add(leg);
        }
      }
      sg.add(tank, cap);
    } else if (st.kind === "wooden_fence") {
      for (let i = -2; i <= 2; i += 1) {
        const post = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.11, 0.95, 0.11)), wallMat);
        post.position.set(i * 1.15, 0.475, 0);
        post.castShadow = true;
        sg.add(post);
      }
      for (const ry of [0.32, 0.74]) {
        const rail = new THREE.Mesh(pool.track(new THREE.BoxGeometry(4.8, 0.08, 0.06)), trimMat);
        rail.position.set(0, ry, 0.04);
        sg.add(rail);
      }
    } else {
      // Vintage warm lamp post
      const post = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(0.05, 0.075, 2.9, 10)), roofMat);
      post.position.set(0, 1.45, 0);
      const globe = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.2, 12, 10)),
        pool.track(
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0xf59e0b,
            emissiveIntensity: 1.4,
            roughness: 0.2,
          }),
        ),
      );
      globe.position.set(0, 2.95, 0);
      sg.add(post, globe);
    }

    group.add(sg);
  }

  // 6. Diegetic 3D Signboards (`"SAND CREEK"`, `"HILLTOP GRADE 6%"`)
  for (const sb of worldKit.signboards) {
    group.add(buildDiegeticSignboard3D(sb, pool));
  }

  // 7. Volumetric God-Rays (`godRays`)
  if (worldKit.godRays?.enabled) {
    group.add(buildVolumetricGodRays(worldKit.godRays, pool));
  }

  return { group, wallBoxes, updateHooks };
}
