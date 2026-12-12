import { findCatalogProp } from "@mehan-studio/assets-core";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import type { StylePackDefinition, StyleQualityTier } from "@mehan-studio/styles";
import * as THREE from "three";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";
import { applyStylizedPbrToMaterial } from "../materials/StylizedPbrTextures.js";
import {
  getOrParseCatalogGlbTemplate,
  instantiateArticulatedGlb,
  type PartTransformOverride,
  type PropCutawayConfig,
  type PropXrayConfig,
} from "./ArticulatedGlb.js";
import {
  buildDiegeticSignboard3D,
  buildVolumetricGodRays,
  createPainterlyFoliageGeometry,
  getPainterlyFoliageTexture,
} from "./StorybookPrimitives.js";
import {
  compileWorldKitToGroup,
  type FoliageAvoidZone,
  interiorFinishWallBoxes,
  worldKitFoliageObstacleBoxes,
  worldKitStructureBoxes,
} from "./WorldKitCompiler.js";
import { interiorDressingObstacleBoxes } from "./InteriorDresser.js";
import { buildCrossSection, buildMicroWorld, buildSpaceVoid, buildUnderwaterReef, CROSS_SECTION_FACE_Z, crossSectionBlockBox } from "./WorldsBeyond.js";

export type EnvironmentZoneKind =
  | "indoor_floor"
  | "road_lane"
  | "sidewalk"
  | "rail_track"
  | "pier_deck"
  | "open_water"
  | "shore_bank"
  | "island_turf"
  | "meadow_ground";

export interface EnvironmentStageZone {
  id: string;
  kind: EnvironmentZoneKind;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  elevationY: number;
}

export interface EnvironmentStageBounds {
  builder: SceneDocumentV1["environment"]["builder"];
  isIndoor: boolean;
  safeStageMinX: number;
  safeStageMaxX: number;
  safeStageMinZ: number;
  safeStageMaxZ: number;
  zones: readonly EnvironmentStageZone[];
}

export interface BuiltEnvironment {
  root: THREE.Group;
  wallBoxes: THREE.Box3[];
  updateAt?: (timeSec: number) => void;
}

export interface BuiltCatalogProp {
  id: string;
  assetId: string;
  root: THREE.Group;
  jointIds?: readonly string[];
  partIds?: readonly string[];
  getJointInitialValue?(jointId: string): number;
  resetJoints?(): void;
  setJointValue?(jointId: string, value: number): void;
  resetParts?(): void;
  setPartOverride?(partId: string, override: PartTransformOverride): void;
  setExplode01?(explode01: number): void;
  setCutaway?(cutaway: PropCutawayConfig | undefined, centerHeightY: number): void;
  setXrayMode?(xray: PropXrayConfig | undefined): void;
  recolorMatchingParts?(resolver: (nodeName: string) => THREE.Color | null): void;
  applyCharacterGouacheToonAndInk?(options?: {
    inkColorHex?: number;
    outlineThicknessM?: number;
    excludeNodeRegex?: RegExp;
  }): void;
  getNodeWorldTransform?(
    nodeName: string,
  ): { position: THREE.Vector3; quaternion: THREE.Quaternion } | null;
  /** Ambient motion and self-moving parts; `travelM` is how far the prop has travelled. */
  updateAt?(timeSec: number, travelM?: number): void;
  /** Nodes that move on their own (joints): anchors for batching rigid parts. */
  isMovableNode?(node: THREE.Object3D): boolean;
}

/**
 * Returns deterministic analytical wall obstacle AABBs for a given `environment.builder`
 * so `CameraSolver` and headless `MathSafeZoneLinter` run in `<1ms` without building GPU meshes.
 */
export function getEnvironmentWallBoxes(
  builder: SceneDocumentV1["environment"]["builder"],
): THREE.Box3[] {
  if (builder === "interior_room") {
    return [
      // Back wall at z = -3.6
      new THREE.Box3(new THREE.Vector3(-4.6, 0, -3.85), new THREE.Vector3(4.6, 3.6, -3.55)),
      // Left wall at x = -4.5
      new THREE.Box3(new THREE.Vector3(-4.75, 0, -3.85), new THREE.Vector3(-4.45, 3.6, 4.5)),
      // Right wall at x = +4.5
      new THREE.Box3(new THREE.Vector3(4.45, 0, -3.85), new THREE.Vector3(4.75, 3.6, 4.5)),
    ];
  }
  return [];
}

/** The railway pass's depot cabin: one definition for the building and for what must avoid it. */
const RAILWAY_CABIN = { x: -9.6, z: 1.2 } as const;

/**
 * Buildings a world's builder puts near the stage (the railway pass's depot cabin, with its roof
 * and porch canopy). Nothing may stand inside them, and the camera must not stand in or look
 * through them. Solver, Director and linter all read this one source.
 */
export function getEnvironmentStructureBoxes(builder: SceneDocumentV1["environment"]["builder"]): THREE.Box3[] {
  if (builder === "cross_section") return [crossSectionBlockBox()];
  if (builder === "railway_pass") {
    return [
      new THREE.Box3(
        new THREE.Vector3(RAILWAY_CABIN.x - 2.75, 0, RAILWAY_CABIN.z - 3.9),
        new THREE.Vector3(RAILWAY_CABIN.x + 4.15, 5.0, RAILWAY_CABIN.z + 3.9),
      ),
    ];
  }
  return [];
}

/** Railway pass: 68 trees down both hillsides (sc = scale, i = index, side = -1 west / +1 east). */
export function railwayTreeLayout(): Array<{ x: number; y: number; z: number; sc: number; i: number; side: number }> {
  const out: Array<{ x: number; y: number; z: number; sc: number; i: number; side: number }> = [];
  for (let i = 0; i < 68; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const tz = 30 - row * 3.8 + (((i * 19) % 7) - 3) * 0.45;
    const minSideDist = side < 0 && tz > -9 && tz < 11 ? 14.5 : 10.8;
    const tx = side * (minSideDist + ((i * 7) % 11) * 2.15);
    // Valley floor height at (tx, tz) so hillside trees sit grounded
    const clear = Math.min(1, Math.max(0, (Math.abs(tx) - 8.5) / 26));
    const ty =
      clear *
      clear *
      (6.5 + Math.sin((tz + 20) * 0.055 + tx * 0.028) * 3.8 + Math.cos((tz + 20) * 0.11 - tx * 0.045) * 2.2);
    out.push({ x: tx, y: ty, z: tz, sc: 0.85 + ((i * 13) % 7) * 0.12, i, side });
  }
  return out;
}

/** Valley corridor: tiered pines on both sides, leaving the road crossing clear. */
export function valleyTreeLayout(): Array<{ x: number; z: number; sc: number; i: number }> {
  const out: Array<{ x: number; z: number; sc: number; i: number }> = [];
  for (let ti = 0; ti < 28; ti += 1) {
    const side = ti % 2 === 0 ? -1 : 1;
    const row = Math.floor(ti / 2);
    const tz = 18 - row * 5.8;
    if (Math.abs(tz + 14.3) < 3.6) continue;
    out.push({ x: side * (6.2 + ((ti * 7) % 9) * 1.35), z: tz, sc: 0.85 + ((ti * 5) % 7) * 0.11, i: ti });
  }
  return out;
}

/** Forest clearing: nine trees in an arc behind the clearing. */
export function forestTreeLayout(): Array<{ x: number; z: number; i: number }> {
  const out: Array<{ x: number; z: number; i: number }> = [];
  for (let i = 0; i < 9; i += 1) {
    const ang = -Math.PI * 0.85 + (i / 8) * Math.PI * 0.85 * 2;
    const rad = 7.5 + (i % 3) * 2.8;
    out.push({ x: Math.sin(ang) * rad, z: -Math.abs(Math.cos(ang) * rad) - 3.5, i });
  }
  return out;
}

const treeBox = (x: number, y0: number, z: number, half: number, top: number) =>
  new THREE.Box3(new THREE.Vector3(x - half, y0, z - half), new THREE.Vector3(x + half, top, z + half));

const builderSceneryCache = new Map<string, THREE.Box3[]>();
/**
 * Everything a set's builder puts up that the camera must not stand in or look through:
 * its buildings and its own trees (the world kit's foliage is added by `getActSceneryBoxes`).
 */
export function getEnvironmentSceneryBoxes(builder: SceneDocumentV1["environment"]["builder"]): THREE.Box3[] {
  const hit = builderSceneryCache.get(builder);
  if (hit) return hit;
  const boxes = [...getEnvironmentStructureBoxes(builder)];
  if (builder === "railway_pass") {
    // Canopy puffs reach 0.78 + 1.05 radius sideways and 3.82 + 0.88 up (times the tree's scale).
    for (const t of railwayTreeLayout()) boxes.push(treeBox(t.x, t.y, t.z, 1.85 * t.sc, t.y + (1.05 + 4.7) * t.sc));
  } else if (builder === "valley_corridor") {
    for (const t of valleyTreeLayout()) boxes.push(treeBox(t.x, 0, t.z, 1.45 * t.sc, 5.75 * t.sc));
  } else if (builder === "forest_clearing") {
    for (const t of forestTreeLayout()) boxes.push(treeBox(t.x, 0, t.z, 1.75, 5.3));
  }
  builderSceneryCache.set(builder, boxes);
  return boxes;
}

/** Builder ground where scattered trees, bushes and rocks may not stand (water, lanes, piers). */
export function foliageAvoidZones(builder: SceneDocumentV1["environment"]["builder"]): FoliageAvoidZone[] {
  return getEnvironmentStageZones(builder)
    .zones.filter((z) => z.kind === "open_water" || z.kind === "road_lane" || z.kind === "pier_deck" || z.kind === "sidewalk")
    .map((z) => ({ minX: z.minX, maxX: z.maxX, minZ: z.minZ, maxZ: z.maxZ }));
}

const sceneryCache = new WeakMap<object, THREE.Box3[]>();
/**
 * Scenery the camera must not stand in or look through (the world kit's trees, bushes and rocks).
 * Unlike walls, it does not make a place indoor.
 */
export function getActSceneryBoxes(environment: SceneDocumentV1["environment"]): THREE.Box3[] {
  const kit = environment.worldKit;
  const structures =
    kit && kit.structures.length > 0
      ? [...getEnvironmentSceneryBoxes(environment.builder), ...worldKitStructureBoxes(kit)]
      : getEnvironmentSceneryBoxes(environment.builder);
  if (!kit?.foliage?.enabled) return structures;
  let boxes = sceneryCache.get(kit);
  if (!boxes) sceneryCache.set(kit, (boxes = worldKitFoliageObstacleBoxes(kit, foliageAvoidZones(environment.builder))));
  return structures.length > 0 ? [...structures, ...boxes] : boxes;
}

/**
 * The walls an act's camera must respect: the world kit's own room when it brings one,
 * otherwise the builder's. Solver, framing gate and linter all read this one source.
 */
export function getActWallBoxes(environment: SceneDocumentV1["environment"]): THREE.Box3[] {
  const finish = environment.worldKit?.interiorFinish;
  if (finish?.enabled) {
    return [...interiorFinishWallBoxes(finish.roomSize, Boolean(finish.roomType)), ...interiorDressingObstacleBoxes(finish)];
  }
  return getEnvironmentWallBoxes(environment.builder);
}

/**
 * Machine-readable semantic ground/water/road/platform zones for every environment builder,
 * consumed by `SocketSolver`, the Director and `MathSafeZoneLinter` so props
 * never land on asphalt lanes, wooden piers, or off platform ledges.
 */
export function getEnvironmentStageZones(
  builder: SceneDocumentV1["environment"]["builder"],
): EnvironmentStageBounds {
  switch (builder) {
    case "interior_room":
      return {
        builder,
        isIndoor: true,
        safeStageMinX: -4.1,
        safeStageMaxX: 4.1,
        safeStageMinZ: -3.2,
        safeStageMaxZ: 3.6,
        zones: [
          { id: "room-floor", kind: "indoor_floor", minX: -4.2, maxX: 4.2, minZ: -3.4, maxZ: 3.8, elevationY: 0 },
        ],
      };
    case "exterior_road":
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -8.6,
        safeStageMaxX: 8.6,
        safeStageMinZ: -16,
        safeStageMaxZ: 16,
        zones: [
          { id: "asphalt-road", kind: "road_lane", minX: -4.8, maxX: 4.8, minZ: -18, maxZ: 18, elevationY: 0 },
          { id: "sidewalk-left", kind: "sidewalk", minX: -9.0, maxX: -5.0, minZ: -18, maxZ: 18, elevationY: 0.1 },
          { id: "sidewalk-right", kind: "sidewalk", minX: 5.0, maxX: 9.0, minZ: -18, maxZ: 18, elevationY: 0.1 },
        ],
      };
    case "coastal_water":
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -4.5,
        safeStageMaxX: 7.5,
        safeStageMinZ: -14,
        safeStageMaxZ: 3.0,
        zones: [
          { id: "left-headland", kind: "shore_bank", minX: -4.8, maxX: 0.1, minZ: -2.4, maxZ: 2.8, elevationY: 0 },
          { id: "wooden-pier", kind: "pier_deck", minX: 0.12, maxX: 2.86, minZ: -1.35, maxZ: -0.02, elevationY: 0.05 },
          { id: "bay-water", kind: "open_water", minX: -12, maxX: 18, minZ: -36, maxZ: 4, elevationY: -0.22 },
        ],
      };
    case "diorama_island":
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -4.8,
        safeStageMaxX: 3.1,
        safeStageMinZ: -4.2,
        safeStageMaxZ: 4.2,
        zones: [
          { id: "island-turf", kind: "island_turf", minX: -5.1, maxX: 3.2, minZ: -4.4, maxZ: 4.4, elevationY: 0 },
          { id: "island-stream", kind: "open_water", minX: 3.25, maxX: 4.6, minZ: -4.6, maxZ: 4.6, elevationY: -0.05 },
        ],
      };
    case "valley_corridor":
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -18,
        safeStageMaxX: 18,
        safeStageMinZ: -64,
        safeStageMaxZ: 32,
        zones: [
          { id: "valley-road", kind: "road_lane", minX: -2.4, maxX: 2.4, minZ: -68, maxZ: 36, elevationY: 0 },
          { id: "valley-west-bank", kind: "meadow_ground", minX: -22, maxX: -2.6, minZ: -68, maxZ: 36, elevationY: 0 },
          { id: "valley-east-bank", kind: "meadow_ground", minX: 2.6, maxX: 22, minZ: -68, maxZ: 36, elevationY: 0 },
          { id: "valley-stream", kind: "open_water", minX: -24, maxX: 24, minZ: -17.2, maxZ: -11.4, elevationY: -0.36 },
        ],
      };
    case "space_void":
      // The floating rock: 18 m across, the stage keeps well inside its rim.
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -11,
        safeStageMaxX: 11,
        safeStageMinZ: -11,
        safeStageMaxZ: 9,
        zones: [{ id: "rock-top", kind: "meadow_ground", minX: -12.5, maxX: 12.5, minZ: -12.5, maxZ: 11, elevationY: 0 }],
      };
    case "cross_section":
      // The dig floor in front of the cut face.
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -12,
        safeStageMaxX: 12,
        safeStageMinZ: CROSS_SECTION_FACE_Z + 1.1,
        safeStageMaxZ: 10,
        zones: [{ id: "dig-floor", kind: "meadow_ground", minX: -16, maxX: 16, minZ: CROSS_SECTION_FACE_Z + 0.4, maxZ: 14, elevationY: 0 }],
      };
    case "railway_pass":
      return {
        builder,
        isIndoor: false,
        safeStageMinX: -16,
        safeStageMaxX: 16,
        safeStageMinZ: -80,
        safeStageMaxZ: 40,
        zones: [
          { id: "rail-west", kind: "rail_track", minX: -2.5, maxX: -0.8, minZ: -86, maxZ: 46, elevationY: 0.14 },
          { id: "rail-east", kind: "rail_track", minX: 0.8, maxX: 2.5, minZ: -86, maxZ: 46, elevationY: 0.14 },
          { id: "station-west", kind: "sidewalk", minX: -8.5, maxX: -2.7, minZ: -80, maxZ: 40, elevationY: 0 },
          { id: "station-east", kind: "sidewalk", minX: 2.7, maxX: 8.5, minZ: -80, maxZ: 40, elevationY: 0 },
        ],
      };
    default:
      return {
        builder,
        isIndoor: builder === "editorial_cyclorama" || builder === "whitebox_arena",
        safeStageMinX: -12,
        safeStageMaxX: 12,
        safeStageMinZ: -14,
        safeStageMaxZ: 10,
        zones: [
          { id: "stage-ground", kind: "meadow_ground", minX: -16, maxX: 16, minZ: -18, maxZ: 14, elevationY: 0 },
        ],
      };
  }
}

/**
 * Generates a tileable 128x128 4-octave normal map `DataTexture` synchronously (`0` network/async decode)
 * for deterministic Frame-0 planar reflective lake/ocean water ripples.
 */
function createProceduralWaterNormalTexture(pool: DisposablePool): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  const sampleH = (u: number, v: number): number => {
    const h1 = Math.sin(u * tau * 2.0 + v * tau * 1.0) * 0.42;
    const h2 = Math.cos(u * tau * 3.0 - v * tau * 4.0 + 0.7) * 0.28;
    const h3 = Math.sin(u * tau * 7.0 + v * tau * 5.0 + 1.4) * 0.16;
    const h4 = Math.cos(u * tau * 11.0 - v * tau * 9.0 + 2.1) * 0.09;
    return h1 + h2 + h3 + h4;
  };
  const step = 1 / size;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const dx = (sampleH(u + step, v) - sampleH(u - step, v)) * 1.85;
      const dy = (sampleH(u, v + step) - sampleH(u, v - step)) * 1.85;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz) || 1;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(((-dx / len) * 0.5 + 0.5) * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(((-dy / len) * 0.5 + 0.5) * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(((nz / len) * 0.5 + 0.5) * 255)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return pool.track(tex);
}

/**
 * Leak-free, linear-HDR-safe planar reflective lake/ocean surface inspired by `three/examples/jsm/objects/Water.js`,
 * with its `HalfFloatType` mirror `WebGLRenderTarget` explicitly tracked inside `DisposablePool` and zero double-tonemapping.
 */
function createReflectiveCinemaWaterMesh(options: {
  width: number;
  depth: number;
  sunDirection: THREE.Vector3;
  sunColorHex: number;
  waterDeepHex: number;
  waterShallowHex: number;
  enableMirrorPass: boolean;
  pool: DisposablePool;
}): { mesh: THREE.Mesh; setTimeSec: (t: number) => void } {
  const {
    width,
    depth,
    sunDirection,
    sunColorHex,
    waterDeepHex,
    waterShallowHex,
    enableMirrorPass,
    pool,
  } = options;
  const geo = pool.track(new THREE.PlaneGeometry(width, depth));
  const normalTex = createProceduralWaterNormalTexture(pool);
  const mirrorRes = enableMirrorPass ? 512 : 64;
  const mirrorTarget = pool.track(
    new THREE.WebGLRenderTarget(mirrorRes, mirrorRes, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    }),
  );

  const textureMatrix = new THREE.Matrix4();
  const eyeVec = new THREE.Vector3(0, 2, 6);

  const mat = pool.track(
    new THREE.ShaderMaterial({
      uniforms: {
        uNormalMap: { value: normalTex },
        uMirrorTex: { value: mirrorTarget.texture },
        uTextureMatrix: { value: textureMatrix },
        uTime: { value: 0 },
        uEye: { value: eyeVec },
        uSunDir: { value: sunDirection.clone().normalize() },
        uSunCol: { value: new THREE.Color(sunColorHex) },
        uWaterDeep: { value: new THREE.Color(waterDeepHex) },
        uWaterShallow: { value: new THREE.Color(waterShallowHex) },
        uHasMirror: { value: enableMirrorPass ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 uTextureMatrix;
        varying vec4 vMirrorCoord;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vMirrorCoord = uTextureMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uNormalMap;
        uniform sampler2D uMirrorTex;
        uniform float uTime;
        uniform vec3 uEye;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uWaterDeep;
        uniform vec3 uWaterShallow;
        uniform int uHasMirror;
        varying vec4 vMirrorCoord;
        varying vec3 vWorldPos;

        vec3 sampleRippleNormal(vec2 xz) {
          vec2 uv0 = xz * 0.19 + vec2(uTime * 0.022, uTime * 0.014);
          vec2 uv1 = xz * 0.37 - vec2(uTime * 0.018, -uTime * 0.024);
          vec2 uv2 = xz * 0.88 + vec2(-uTime * 0.031, uTime * 0.019);
          vec3 n0 = texture2D(uNormalMap, uv0).xyz * 2.0 - 1.0;
          vec3 n1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
          vec3 combined = n0 * 0.52 + n1 * 0.33 + n2 * 0.15;
          return normalize(vec3(combined.x * 0.55, 1.0, combined.y * 0.55));
        }

        void main() {
          vec3 N = sampleRippleNormal(vWorldPos.xz);
          vec3 V = normalize(uEye - vWorldPos);
          float dist = length(uEye - vWorldPos);

          // Schlick Fresnel reflection factor
          float cosTheta = max(dot(V, N), 0.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 4.6);

          vec3 reflCol;
          if (uHasMirror == 1) {
            vec2 projUv = vMirrorCoord.xy / max(0.001, vMirrorCoord.w);
            vec2 distort = N.xz * (0.016 + 0.11 / max(2.0, dist));
            reflCol = texture2D(uMirrorTex, clamp(projUv + distort, 0.002, 0.998)).rgb;
          } else {
            // Fast Draft sky-horizon analytical reflection
            float horizonMix = clamp(1.0 - V.y * 2.2, 0.0, 1.0);
            reflCol = mix(uWaterShallow * 1.4, uSunCol * 0.95, pow(horizonMix, 1.8));
          }

          // Glittering sunset sun-path specular reflection on water wave crests
          vec3 R = reflect(-uSunDir, N);
          float sunSpecTight = pow(max(dot(V, R), 0.0), 140.0) * 2.2;
          float sunSpecBroad = pow(max(dot(V, R), 0.0), 22.0) * 0.34;
          vec3 specular = uSunCol * (sunSpecTight + sunSpecBroad);

          // Shallow bank color near z > -3.5m blending to deep tranquil lake indigo-teal toward horizon
          float shoreFactor = 1.0 - smoothstep(-1.5, -14.0, vWorldPos.z);
          vec3 bodyCol = mix(uWaterDeep, uWaterShallow, shoreFactor * 0.65);

          vec3 col = mix(bodyCol, reflCol, clamp(fresnel * 0.92, 0.14, 0.94)) + specular;
          // Atmospheric distance haze blend toward horizon
          float farFade = smoothstep(22.0, 88.0, dist);
          col = mix(col, mix(uWaterDeep, uSunCol * 0.62, 0.38), farFade * 0.45);

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    }),
  );

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI * 0.5;

  if (enableMirrorPass) {
    const mirrorPlane = new THREE.Plane();
    const normal = new THREE.Vector3();
    const mirrorWorldPos = new THREE.Vector3();
    const camWorldPos = new THREE.Vector3();
    const rotMat = new THREE.Matrix4();
    const lookAtPos = new THREE.Vector3();
    const clipPlane = new THREE.Vector4();
    const view = new THREE.Vector3();
    const target = new THREE.Vector3();
    const q = new THREE.Vector4();
    const mirrorCamera = new THREE.PerspectiveCamera();

    mesh.onBeforeRender = (renderer, scene, camera) => {
      const persp = camera as THREE.PerspectiveCamera;
      mirrorWorldPos.setFromMatrixPosition(mesh.matrixWorld);
      camWorldPos.setFromMatrixPosition(persp.matrixWorld);
      rotMat.extractRotation(mesh.matrixWorld);
      normal.set(0, 0, 1).applyMatrix4(rotMat);

      view.subVectors(mirrorWorldPos, camWorldPos);
      if (view.dot(normal) > 0) return;

      view.reflect(normal).negate().add(mirrorWorldPos);
      rotMat.extractRotation(persp.matrixWorld);
      lookAtPos.set(0, 0, -1).applyMatrix4(rotMat).add(camWorldPos);
      target.subVectors(mirrorWorldPos, lookAtPos).reflect(normal).negate().add(mirrorWorldPos);

      mirrorCamera.position.copy(view);
      mirrorCamera.up.set(0, 1, 0).applyMatrix4(rotMat).reflect(normal);
      mirrorCamera.lookAt(target);
      mirrorCamera.far = persp.far;
      mirrorCamera.updateMatrixWorld();
      mirrorCamera.projectionMatrix.copy(persp.projectionMatrix);

      textureMatrix.set(
        0.5, 0.0, 0.0, 0.5,
        0.0, 0.5, 0.0, 0.5,
        0.0, 0.0, 0.5, 0.5,
        0.0, 0.0, 0.0, 1.0,
      );
      textureMatrix.multiply(mirrorCamera.projectionMatrix);
      textureMatrix.multiply(mirrorCamera.matrixWorldInverse);

      mirrorPlane.setFromNormalAndCoplanarPoint(normal, mirrorWorldPos);
      mirrorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);
      clipPlane.set(
        mirrorPlane.normal.x,
        mirrorPlane.normal.y,
        mirrorPlane.normal.z,
        mirrorPlane.constant,
      );
      const pm = mirrorCamera.projectionMatrix.elements;
      q.x = (Math.sign(clipPlane.x) + pm[8]!) / pm[0]!;
      q.y = (Math.sign(clipPlane.y) + pm[9]!) / pm[5]!;
      q.z = -1.0;
      q.w = (1.0 + pm[10]!) / pm[14]!;
      clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
      pm[2] = clipPlane.x;
      pm[6] = clipPlane.y;
      pm[10] = clipPlane.z + 1.0 - 0.003;
      pm[14] = clipPlane.w;

      eyeVec.copy(camWorldPos);

      const prevTarget = renderer.getRenderTarget();
      const prevShadowAuto = renderer.shadowMap.autoUpdate;
      const prevToneMapping = renderer.toneMapping;
      mesh.visible = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.toneMapping = THREE.NoToneMapping;

      renderer.setRenderTarget(mirrorTarget);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear(true, true, false);
      renderer.render(scene, mirrorCamera);

      mesh.visible = true;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.toneMapping = prevToneMapping;
      renderer.setRenderTarget(prevTarget);
    };
  } else {
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      eyeVec.setFromMatrixPosition(camera.matrixWorld);
    };
  }

  return {
    mesh,
    setTimeSec(t: number) {
      mat.uniforms.uTime!.value = t;
    },
  };
}

/**
 * Single-draw-call (`InstancedMesh`) lush 3D grass meadow patch for outdoor stages (`<= 1,100` triangles total).
 */
function buildInstancedMeadowGrass(options: {
  count: number;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  seed: number;
  tintHex: number;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
}): THREE.InstancedMesh {
  const { count, centerX, centerZ, radiusX, radiusZ, seed, tintHex, stylePack, styleParams, pool } =
    options;
  // Curved 5-vertex, 3-triangle tapered grass blade grounded at y = 0
  const bladeGeo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    -0.016, 0.0, 0.0,
     0.016, 0.0, 0.0,
    -0.010, 0.11, 0.012,
     0.010, 0.11, 0.012,
     0.000, 0.24, 0.038,
  ]);
  const normals = new Float32Array([
    0, 0.35, 0.94,
    0, 0.35, 0.94,
    0, 0.45, 0.89,
    0, 0.45, 0.89,
    0, 0.55, 0.83,
  ]);
  bladeGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  bladeGeo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  bladeGeo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  pool.track(bladeGeo);

  const grassMat = pool.track(
    stylePack.createMaterial("fabric", { tintHex }, styleParams),
  );
  grassMat.side = THREE.DoubleSide;

  const inst = new THREE.InstancedMesh(bladeGeo, grassMat, count);
  inst.castShadow = false;
  inst.receiveShadow = true;
  // Ensure DisposablePool releases the internal instanceMatrix WebGL buffer on teardown
  pool.track({ dispose: () => inst.dispose() });

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const baseCol = new THREE.Color(tintHex);
  for (let i = 0; i < count; i += 1) {
    // Halton/golden-angle deterministic scatter
    const u1 = ((i * 0.61803398875 + seed * 0.013) % 1 + 1) % 1;
    const u2 = ((i * 0.38196601125 + seed * 0.029) % 1 + 1) % 1;
    const r = Math.sqrt(u1);
    const theta = u2 * Math.PI * 2;
    const gx = centerX + Math.cos(theta) * radiusX * r;
    const gz = centerZ + Math.sin(theta) * radiusZ * r;
    dummy.position.set(gx, -0.01, gz);
    dummy.rotation.set(
      (u1 - 0.5) * 0.25,
      ((i * 2.39996) % (Math.PI * 2)),
      (u2 - 0.5) * 0.22,
    );
    const hScale = 0.72 + ((i * 7) % 11) * 0.065;
    dummy.scale.set(0.9 + (i % 3) * 0.2, hScale, 1.0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    const shade = 0.82 + ((i * 13) % 9) * 0.045;
    col.copy(baseCol).multiplyScalar(shade);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) {
    inst.instanceColor.needsUpdate = true;
    pool.track({
      dispose: () => {
        // Explicitly cleaned by inst.dispose()
      },
    });
  }
  return inst;
}

function createWhiteboxGridFloorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float stepSize, float thickness) {
        vec2 g = abs(fract(coord / stepSize - 0.5) - 0.5) / fwidth(coord / stepSize);
        float line = min(g.x, g.y);
        return 1.0 - min(line / thickness, 1.0);
      }

      void main() {
        float sub = gridLine(vWorldPos.xz, 0.5, 0.85);
        float minor = gridLine(vWorldPos.xz, 1.0, 1.25);
        float major = gridLine(vWorldPos.xz, 5.0, 1.95);
        float dist = length(vWorldPos.xz);
        float distFade = clamp(1.0 - dist / 48.0, 0.0, 1.0);

        // RAGE Crash-Test Studio Porcelain Floor (#f4f6f9) + International Orange (#ff4d00) center cross & ring
        vec3 base = vec3(0.957, 0.965, 0.976);
        vec3 col = mix(base, vec3(0.88, 0.905, 0.94), sub * 0.42 * distFade);
        col = mix(col, vec3(0.76, 0.81, 0.88), minor * 0.72 * distFade);
        col = mix(col, vec3(0.47, 0.55, 0.66), major * 0.88 * distFade);

        float ring = 1.0 - smoothstep(0.0, 0.045, abs(dist - 2.4));
        float crossX = (1.0 - smoothstep(0.0, 0.03, abs(vWorldPos.x))) * step(abs(vWorldPos.z), 0.65);
        float crossZ = (1.0 - smoothstep(0.0, 0.03, abs(vWorldPos.z))) * step(abs(vWorldPos.x), 0.65);
        float orangeMark = clamp(ring * 0.65 + max(crossX, crossZ) * 0.9, 0.0, 1.0);
        col = mix(col, vec3(1.0, 0.302, 0.0), orangeMark * distFade);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function buildEnvironmentWorld(options: {
  environment: SceneDocumentV1["environment"];
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  quality?: StyleQualityTier;
  pool: DisposablePool;
}): BuiltEnvironment {
  const { environment, stylePack, styleParams, quality = "ultra", pool } = options;
  const root = new THREE.Group();
  root.name = `env-${environment.builder}`;
  const wallBoxes = getEnvironmentWallBoxes(environment.builder);
  const updateHooks: Array<(timeSec: number) => void> = [];

  // Declarative World & Set Foundry (`mehan.world_kit/v1`) short-circuit — replaces hardcoded switch cases!
  // A kit that brings its own ground (terrain or interior finish) replaces the builder; a kit
  // with only structures, paths or foliage sits on the builder's ground (beach, road, meadow).
  const kitHasGround = Boolean(environment.worldKit?.terrain || environment.worldKit?.interiorFinish?.enabled);
  let kitWallBoxes: THREE.Box3[] = [];
  if (environment.worldKit) {
    const compiled = compileWorldKitToGroup({
      worldKit: environment.worldKit,
      stylePack,
      styleParams,
      quality,
      pool,
      foliageAvoid: foliageAvoidZones(environment.builder),
    });
    root.add(compiled.group);
    updateHooks.push(...compiled.updateHooks);
    kitWallBoxes = compiled.wallBoxes;
  }
  if (environment.worldKit && kitHasGround) {
    const compiled = { wallBoxes: kitWallBoxes };
    for (const sb of environment.signboards ?? []) {
      root.add(buildDiegeticSignboard3D(sb, pool));
    }
    if (environment.godRays?.enabled) {
      root.add(buildVolumetricGodRays(environment.godRays, pool));
    }
    return {
      root,
      wallBoxes: compiled.wallBoxes.length > 0 ? compiled.wallBoxes : wallBoxes,
      ...(updateHooks.length > 0
        ? {
            updateAt: (timeSec: number) => {
              for (const fn of updateHooks) fn(timeSec);
            },
          }
        : {}),
    };
  }

  switch (environment.builder) {
    case "interior_room": {
      const floorMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x87562f }, styleParams),
      );
      const plankAltMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x9c673b }, styleParams),
      );
      const wallMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xebe3d5 }, styleParams),
      );
      const wainscotMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x7c5a3e }, styleParams),
      );
      const frameMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x1e293b }, styleParams),
      );
      const rugMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x8f3929 }, styleParams),
      );
      const rugTrimMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0xd9c8b0 }, styleParams),
      );
      const skyGlowMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0x93c5fd, emissiveIntensity: 1.05 },
          styleParams,
        ),
      );
      // Soft Fresnel-feathered volumetric window sunbeam (eliminates hard polygon cone edges!)
      const beamMat = pool.track(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uColor: { value: new THREE.Color(0xfff4d6) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewV;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormalV = normalize(normalMatrix * normal);
              vViewV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform vec3 uColor;
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewV;
            void main() {
              float edgeSoft = pow(abs(dot(normalize(vNormalV), normalize(vViewV))), 2.2);
              float vFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
              float alpha = edgeSoft * vFade * 0.065;
              gl_FragColor = vec4(uColor, alpha);
            }
          `,
        }),
      );

      // Layered honey-oak floor + alternating plank strips + grounded woven studio rug
      const floor = new THREE.Mesh(pool.track(new THREE.BoxGeometry(9.2, 0.16, 8.4)), floorMat);
      floor.position.set(0, -0.08, 0.3);
      floor.receiveShadow = true;
      root.add(floor);

      const stripGeo = pool.track(new THREE.BoxGeometry(0.44, 0.008, 8.2));
      for (let x = -4.0; x <= 4.0; x += 0.92) {
        const strip = new THREE.Mesh(stripGeo, plankAltMat);
        strip.position.set(x, 0.004, 0.3);
        strip.receiveShadow = true;
        root.add(strip);
      }

      const rugOuter = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(1.92, 1.92, 0.012, 32)),
        rugTrimMat,
      );
      rugOuter.position.set(-0.05, 0.006, -0.45);
      rugOuter.receiveShadow = true;
      const rugInner = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(1.78, 1.78, 0.014, 32)),
        rugMat,
      );
      rugInner.position.set(-0.05, 0.008, -0.45);
      rugInner.receiveShadow = true;
      root.add(rugOuter, rugInner);

      // Boolean CSG window aperture cut into the back wall using three-bvh-csg
      const wallBaseGeo = new THREE.BoxGeometry(9.2, 3.6, 0.28);
      const windowCutGeo = new THREE.BoxGeometry(2.2, 1.55, 0.8);
      const wallBrush = new Brush(wallBaseGeo, wallMat);
      wallBrush.position.set(0, 1.8, -3.7);
      wallBrush.updateMatrixWorld(true);

      const cutBrush = new Brush(windowCutGeo, wallMat);
      cutBrush.position.set(1.65, 2.02, -3.7);
      cutBrush.updateMatrixWorld(true);

      const evaluator = new Evaluator();
      evaluator.useGroups = false;
      const carvedWall = evaluator.evaluate(wallBrush, cutBrush, SUBTRACTION);
      pool.track(carvedWall.geometry);
      carvedWall.receiveShadow = true;
      carvedWall.castShadow = true;
      root.add(carvedWall);

      wallBrush.disposeCacheData();
      cutBrush.disposeCacheData();
      wallBaseGeo.dispose();
      windowCutGeo.dispose();

      // Wainscot lower wood paneling along back & side walls
      const backWainscot = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(9.1, 1.05, 0.05)),
        wainscotMat,
      );
      backWainscot.position.set(0, 0.525, -3.54);
      backWainscot.receiveShadow = true;
      root.add(backWainscot);

      // Side walls
      const sideGeo = pool.track(new THREE.BoxGeometry(0.28, 3.6, 8.4));
      const leftWall = new THREE.Mesh(sideGeo, wallMat);
      leftWall.position.set(-4.6, 1.8, 0.3);
      leftWall.receiveShadow = true;
      const rightWall = new THREE.Mesh(sideGeo, wallMat);
      rightWall.position.set(4.6, 1.8, 0.3);
      rightWall.receiveShadow = true;
      root.add(leftWall, rightWall);

      // Window sill, mullions, twilight sky pane & diagonal volumetric moonbeam shaft
      const sill = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.42, 0.09, 0.42)), frameMat);
      sill.position.set(1.65, 1.24, -3.66);
      root.add(sill);

      const mullionV = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.06, 1.55, 0.1)), frameMat);
      mullionV.position.set(1.65, 2.02, -3.68);
      const mullionH = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.2, 0.06, 0.1)), frameMat);
      mullionH.position.set(1.65, 2.06, -3.68);
      root.add(mullionV, mullionH);

      const skyBackdrop = new THREE.Mesh(
        pool.track(new THREE.PlaneGeometry(3.2, 2.4)),
        skyGlowMat,
      );
      skyBackdrop.position.set(1.65, 2.06, -4.55);
      root.add(skyBackdrop);

      // Soft stylized rolling hills & warm sky vista visible outside the window (`cueDepth` plane 1)
      const isNightIndoor =
        environment.lightMood === "practical_night" || environment.lightMood === "tense_lab";
      const distantHillMat = pool.track(
        stylePack.createMaterial(
          "paper",
          { tintHex: isNightIndoor ? 0x1e293b : 0x6ea657 },
          styleParams,
        ),
      );
      const distantRidgeMat = pool.track(
        stylePack.createMaterial(
          "paper",
          { tintHex: isNightIndoor ? 0x334155 : 0x89b796 },
          styleParams,
        ),
      );
      const moonOrbMat = pool.track(
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false }),
      );
      const hillBack = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.95, 18, 12)),
        distantRidgeMat,
      );
      hillBack.scale.set(1.55, 0.72, 0.35);
      hillBack.position.set(1.38, 1.32, -4.34);
      const hillFront = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.75, 18, 12)),
        distantHillMat,
      );
      hillFront.scale.set(1.42, 0.65, 0.32);
      hillFront.position.set(2.15, 1.24, -4.22);
      const windowMoon = new THREE.Mesh(
        pool.track(new THREE.CircleGeometry(0.18, 20)),
        moonOrbMat,
      );
      windowMoon.position.set(2.04, 2.44, -4.42);
      root.add(hillBack, hillFront, windowMoon);

      const lightShaft = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.75, 1.35, 3.8, 16, 1, true)),
        beamMat,
      );
      lightShaft.position.set(0.95, 1.35, -1.95);
      lightShaft.rotation.set(0.68, -0.28, 0.22);
      root.add(lightShaft);

      // Set-Dressing on Left Back Wall: Chalkboard + Reagent Wall Rack with Glowing Flasks
      const boardFrame = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.75, 1.12, 0.06)),
        wainscotMat,
      );
      boardFrame.position.set(-1.35, 2.05, -3.53);
      root.add(boardFrame);

      const slateMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x2c4257 }, styleParams),
      );
      const chalkMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const boardSlate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.62, 0.98, 0.03)),
        slateMat,
      );
      boardSlate.position.set(-1.35, 2.05, -3.5);
      root.add(boardSlate);

      const chalkLineGeo = pool.track(new THREE.BoxGeometry(0.62, 0.03, 0.015));
      for (let row = 0; row < 3; row += 1) {
        const line = new THREE.Mesh(chalkLineGeo, chalkMat);
        line.position.set(-1.46 + row * 0.12, 2.26 - row * 0.19, -3.48);
        root.add(line);
      }

      // Hanging Warm Studio Pendant Lamp above center-right workbench area
      const cord = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.014, 0.014, 0.85, 8)),
        frameMat,
      );
      cord.position.set(0.35, 3.18, -1.05);
      const shade = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.28, 0.22, 18)),
        frameMat,
      );
      shade.position.set(0.35, 2.72, -1.05);
      const bulbMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0xfef08a, emissiveIntensity: 2.2 },
          styleParams,
        ),
      );
      const bulb = new THREE.Mesh(pool.track(new THREE.SphereGeometry(0.08, 12, 10)), bulbMat);
      bulb.position.set(0.35, 2.61, -1.05);
      root.add(cord, shade, bulb);
      break;
    }

    case "exterior_trench": {
      const earthMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x6b5b4d }, styleParams),
      );
      const plankMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x854d0e }, styleParams),
      );
      const sandbagMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0xa89f81 }, styleParams),
      );

      const blockGeo = new THREE.BoxGeometry(16, 2.4, 16);
      const channelGeo = new THREE.BoxGeometry(3.2, 1.6, 16.4);
      const blockBrush = new Brush(blockGeo, earthMat);
      blockBrush.position.set(0, -0.4, 0);
      blockBrush.updateMatrixWorld(true);

      const channelBrush = new Brush(channelGeo, earthMat);
      channelBrush.position.set(0, 0.8, 0);
      channelBrush.updateMatrixWorld(true);

      const evaluator = new Evaluator();
      evaluator.useGroups = false;
      const trenchMesh = evaluator.evaluate(blockBrush, channelBrush, SUBTRACTION);
      pool.track(trenchMesh.geometry);
      trenchMesh.receiveShadow = true;
      root.add(trenchMesh);

      blockBrush.disposeCacheData();
      channelBrush.disposeCacheData();
      blockGeo.dispose();
      channelGeo.dispose();

      // Duckboard floor planks at y = 0 + sandbag parapet rim
      const plankGeo = pool.track(new THREE.BoxGeometry(2.6, 0.06, 0.45));
      const bagGeo = pool.track(new THREE.CapsuleGeometry(0.14, 0.34, 6, 10));
      for (let z = -5; z <= 5; z += 1.0) {
        const p = new THREE.Mesh(plankGeo, plankMat);
        p.position.set(0, -0.03, z);
        p.receiveShadow = true;
        root.add(p);

        for (const sx of [-1.85, 1.85]) {
          const bag = new THREE.Mesh(bagGeo, sandbagMat);
          bag.rotation.x = Math.PI * 0.5;
          bag.position.set(sx, 0.92, z);
          bag.castShadow = true;
          root.add(bag);
        }
      }
      break;
    }

    case "exterior_road": {
      const asphaltMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x334155 }, styleParams),
      );
      const curbMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xcbd5e1 }, styleParams),
      );
      const stripeMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xfacc15, emissiveIntensity: 0.7 }, styleParams),
      );
      const poleMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x475569 }, styleParams),
      );

      const road = new THREE.Mesh(pool.track(new THREE.BoxGeometry(10, 0.16, 36)), asphaltMat);
      road.position.set(0, -0.08, 0);
      road.receiveShadow = true;
      root.add(road);

      const sidewalkGeo = pool.track(new THREE.BoxGeometry(4, 0.24, 36));
      const swL = new THREE.Mesh(sidewalkGeo, curbMat);
      swL.position.set(-7, -0.02, 0);
      swL.receiveShadow = true;
      const swR = new THREE.Mesh(sidewalkGeo, curbMat);
      swR.position.set(7, -0.02, 0);
      swR.receiveShadow = true;
      root.add(swL, swR);

      const dashGeo = pool.track(new THREE.BoxGeometry(0.18, 0.012, 1.8));
      const poleGeo = pool.track(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 10));
      for (let z = -12; z <= 12; z += 4.0) {
        const dash = new THREE.Mesh(dashGeo, stripeMat);
        dash.position.set(0, 0.008, z);
        root.add(dash);

        if (Math.abs(z) % 8 === 4) {
          const pole = new THREE.Mesh(poleGeo, poleMat);
          pole.position.set(-5.3, 1.8, z);
          pole.castShadow = true;
          root.add(pole);
        }
      }

      // Stylized urban town facades behind sidewalks (prevents empty ocean void along city avenue!)
      const facadeColors = [0xd8c3a5, 0xc29b7d, 0x94a3b8, 0xb5836b, 0x8fa3ad] as const;
      const roofMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x475569 }, styleParams));
      const winLitMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xfef3c7, emissiveIntensity: 0.75 }, styleParams),
      );
      for (let bi = 0; bi < 6; bi += 1) {
        const bz = -14 + bi * 5.6;
        const bh = 5.4 + (bi % 3) * 1.45;
        const fMat = pool.track(
          stylePack.createMaterial("paper", { tintHex: facadeColors[bi % facadeColors.length]! }, styleParams),
        );
        for (const side of [-1, 1] as const) {
          const bldg = new THREE.Mesh(pool.track(new THREE.BoxGeometry(4.4, bh, 4.8)), fMat);
          bldg.position.set(side * 11.4, bh * 0.5, bz);
          bldg.receiveShadow = true;
          const cornice = new THREE.Mesh(pool.track(new THREE.BoxGeometry(4.7, 0.24, 5.0)), roofMat);
          cornice.position.set(side * 11.4, bh + 0.12, bz);
          root.add(bldg, cornice);
          for (const wy of [2.2, 4.1]) {
            if (wy > bh - 0.8) continue;
            for (const wzOff of [-1.2, 0, 1.2]) {
              const win = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.12, 0.92, 0.68)), winLitMat);
              win.position.set(side * 9.18, wy, bz + wzOff);
              root.add(win);
            }
          }
        }
      }
      break;
    }

    case "diorama_island": {
      const topMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x459a58 }, styleParams),
      );
      const ridgeMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x357f47 }, styleParams),
      );
      const crustMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x92400e }, styleParams),
      );
      const stoneStrataMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
      );
      const waterMat = pool.track(
        stylePack.createMaterial("glass", { tintHex: 0x38bdf8, opacity: 0.76 }, styleParams),
      );
      const rimMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x292524 }, styleParams),
      );
      const brassMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xf59e0b }, styleParams),
      );

      // Wide stable tabletop island turf (11m x 9.8m) so staged furniture never overhangs platform edges
      const grass = new THREE.Mesh(pool.track(new THREE.BoxGeometry(11.0, 0.18, 9.8)), topMat);
      grass.position.set(0, -0.09, 0);
      grass.receiveShadow = true;

      const hillLedge = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(3.4, 0.3, 2.5)),
        ridgeMat,
      );
      hillLedge.position.set(-3.4, 0.14, -3.2);
      hillLedge.castShadow = true;
      hillLedge.receiveShadow = true;

      const stream = new THREE.Mesh(pool.track(new THREE.BoxGeometry(1.35, 0.14, 9.84)), waterMat);
      stream.position.set(3.85, -0.05, 0);

      const soil = new THREE.Mesh(pool.track(new THREE.BoxGeometry(10.76, 0.48, 9.56)), crustMat);
      soil.position.set(0, -0.42, 0);

      const bedrock = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(10.56, 0.46, 9.36)),
        stoneStrataMat,
      );
      bedrock.position.set(0, -0.89, 0);

      const basePlinth = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(11.3, 0.2, 10.1)),
        rimMat,
      );
      basePlinth.position.set(0, -1.22, 0);

      const nameplate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.5, 0.1, 0.06)),
        brassMat,
      );
      nameplate.position.set(0, -1.22, 5.06);

      // Smooth organic river boulders & glowing camp lantern post
      const rockGeo = pool.track(new THREE.IcosahedronGeometry(0.32, 2));
      const rPos = rockGeo.attributes.position!;
      for (let vi = 0; vi < rPos.count; vi += 1) {
        const vx = rPos.getX(vi);
        const vy = rPos.getY(vi);
        const vz = rPos.getZ(vi);
        const n = 1 + 0.16 * Math.sin(vx * 9.3 + vz * 7.1) + 0.09 * Math.cos(vy * 11.4 - vx * 5.7);
        rPos.setXYZ(vi, vx * n, Math.max(-0.18, vy * 0.78 * n), vz * n);
      }
      rockGeo.computeVertexNormals();
      const r1 = new THREE.Mesh(rockGeo, stoneStrataMat);
      r1.position.set(1.25, 0.12, -1.7);
      r1.castShadow = true;
      const r2 = new THREE.Mesh(rockGeo, stoneStrataMat);
      r2.scale.setScalar(0.68);
      r2.position.set(2.95, 0.08, -0.9);

      root.add(grass, hillLedge, stream, soil, bedrock, basePlinth, nameplate, r1, r2);
      break;
    }

    case "open_horizon": {
      const groundMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x3f6212 }, styleParams),
      );
      const pathMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xd6d3d1 }, styleParams),
      );
      const ridgeNearMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x334155 }, styleParams),
      );
      const ridgeFarMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
      );

      const meadow = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(42, 42, 0.2, 32)), groundMat);
      meadow.position.set(0, -0.1, 0);
      meadow.receiveShadow = true;
      root.add(meadow);

      const gravelPath = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(2.6, 2.8, 0.03, 24)), pathMat);
      gravelPath.position.set(0, 0.01, -0.4);
      gravelPath.receiveShadow = true;
      root.add(gravelPath);

      const hillGeo = pool.track(new THREE.SphereGeometry(12, 22, 12));
      for (let i = -2; i <= 2; i += 1) {
        const nearHill = new THREE.Mesh(hillGeo, ridgeNearMat);
        nearHill.scale.set(1.3, 0.26 + Math.abs(i) * 0.04, 0.55);
        nearHill.position.set(i * 9.5, -0.4, -18 - (i % 2) * 3);
        root.add(nearHill);

        const farHill = new THREE.Mesh(hillGeo, ridgeFarMat);
        farHill.scale.set(1.8, 0.42 + ((i + 3) % 2) * 0.08, 0.65);
        farHill.position.set(i * 13.0 + 4.0, -0.2, -32);
        root.add(farHill);
      }
      break;
    }

    case "coastal_water": {
      const isCinema = stylePack.manifest.id === "cinema-3d";
      const plankTones = [0x8c6d53, 0x735741, 0x9c7e63, 0x634835] as const;
      const pilingMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x4a3525 }, styleParams),
      );
      const grassyBankMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x3b5e2b }, styleParams),
      );
      const bankSoilMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x4b4338 }, styleParams),
      );
      const distantShoreMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x2f4834 }, styleParams),
      );

      // 1) Tranquil reflective lake / coastal bay at y = -0.22m
      const isGoldenOrDusk =
        environment.lightMood === "golden_hour" ||
        environment.lightMood === "dusk" ||
        environment.lightMood === "ember";
      const sunTheta = THREE.MathUtils.degToRad(
        152 + Math.max(0, Math.min(1, environment.timeOfDay01)) * 56,
      );
      const sunPhi = THREE.MathUtils.degToRad(90 - (isGoldenOrDusk ? 2.4 : 18));
      const horizonSunDir = new THREE.Vector3().setFromSphericalCoords(1, sunPhi, sunTheta);

      if (isCinema) {
        const reflectiveWater = createReflectiveCinemaWaterMesh({
          width: 150,
          depth: 150,
          sunDirection: horizonSunDir,
          sunColorHex: isGoldenOrDusk ? 0xffbf86 : 0xfff5e0,
          waterDeepHex: isGoldenOrDusk ? 0x24384d : 0x0f3b52,
          waterShallowHex: isGoldenOrDusk ? 0x354d61 : 0x165b6e,
          enableMirrorPass: quality !== "draft",
          pool,
        });
        reflectiveWater.mesh.position.set(0, -0.22, -16);
        root.add(reflectiveWater.mesh);
        updateHooks.push(reflectiveWater.setTimeSec);
      } else {
        const oceanMat = pool.track(
          stylePack.createMaterial("liquid", { tintHex: 0x0369a1 }, styleParams),
        );
        const sea = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(130, 130)), oceanMat);
        sea.rotation.x = -Math.PI * 0.5;
        sea.position.set(0, -0.22, -14);
        sea.receiveShadow = true;
        root.add(sea);
      }

      // 2) Gently sloping lush grassy headland bank on stage left (`x <= +0.25m`, `y = 0.0m` ground lock)
      //    leaving `x > +0.25m` wide-open reflective water underneath the wooden lakeside dock!
      const bankSoil = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(2.45, 2.95, 0.3, 32)),
        bankSoilMat,
      );
      bankSoil.scale.set(1.06, 1.0, 1.08);
      bankSoil.position.set(-2.22, -0.16, 0.25);
      bankSoil.receiveShadow = true;
      root.add(bankSoil);

      const grassyPad = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(2.32, 2.62, 0.08, 32)),
        grassyBankMat,
      );
      grassyPad.scale.set(1.05, 1.0, 1.06);
      grassyPad.position.set(-2.22, -0.04, 0.28);
      grassyPad.receiveShadow = true;
      root.add(grassyPad);

      // Gentle grassy hill rise behind left bank (`x = -5.8m, z = -3.9m`) so stage-left foreground props at y=0 stay 100% unburied
      const leftKnoll = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(3.0, 24, 16)),
        grassyBankMat,
      );
      leftKnoll.scale.set(1.15, 0.32, 0.95);
      leftKnoll.position.set(-5.75, -0.18, -3.85);
      leftKnoll.receiveShadow = true;
      root.add(leftKnoll);

      // Single-draw-call 3D meadow grass blades across the left grassy headland
      const bankGrass = buildInstancedMeadowGrass({
        count: 820,
        centerX: -1.45,
        centerZ: 0.12,
        radiusX: 2.15,
        radiusZ: 2.15,
        seed: 41,
        tintHex: 0x456f2c,
        stylePack,
        styleParams,
        pool,
      });
      root.add(bankGrass);

      // 3) Weathered multi-tone wooden lakeside pier / dock extending cleanly out over open water (`y = +0.03m`)
      const plankMats = plankTones.map((hex) =>
        pool.track(stylePack.createMaterial("wood", { tintHex: hex }, styleParams)),
      );
      const pierZ = -0.68;
      const beamGeo = pool.track(new THREE.BoxGeometry(2.76, 0.085, 0.11));
      for (const bz of [-0.48, 0.48]) {
        const stringer = new THREE.Mesh(beamGeo, pilingMat);
        stringer.position.set(1.44, -0.025, pierZ + bz);
        stringer.castShadow = true;
        stringer.receiveShadow = true;
        root.add(stringer);
      }

      const plankGeo = pool.track(new THREE.BoxGeometry(0.185, 0.044, 1.24));
      let plankIdx = 0;
      for (let px = 0.12; px <= 2.76; px += 0.205) {
        const plank = new THREE.Mesh(plankGeo, plankMats[plankIdx % plankMats.length]!);
        plank.position.set(px, 0.032, pierZ);
        plank.castShadow = true;
        plank.receiveShadow = true;
        root.add(plank);
        plankIdx += 1;
      }

      const pilingGeo = pool.track(new THREE.CylinderGeometry(0.064, 0.072, 0.64, 14));
      for (const [px, pz] of [
        [0.24, pierZ - 0.56],
        [0.24, pierZ + 0.56],
        [1.46, pierZ - 0.56],
        [1.46, pierZ + 0.56],
        [2.66, pierZ - 0.56],
        [2.66, pierZ + 0.56],
      ] as const) {
        const post = new THREE.Mesh(pilingGeo, pilingMat);
        post.position.set(px, -0.04, pz);
        post.castShadow = true;
        post.receiveShadow = true;
        root.add(post);
      }

      // 4) Soft rolling opposite lakeshore hills across the far water (`z = -46m`)
      const farHillMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x263829 }, styleParams),
      );
      const farHillGeo = pool.track(new THREE.SphereGeometry(16, 24, 14));
      for (const [hx, hz, sx, sy] of [
        [-26, -46, 1.65, 0.14],
        [0, -48, 1.85, 0.11],
        [26, -45, 1.55, 0.15],
      ] as const) {
        const hill = new THREE.Mesh(farHillGeo, farHillMat);
        hill.scale.set(sx, sy, 0.32);
        hill.position.set(hx, -0.35, hz);
        root.add(hill);
      }
      break;
    }

    case "underwater_reef":
    case "space_void":
    case "micro_world":
    case "cross_section": {
      const ctx = { root, stylePack, styleParams, pool, updateHooks, seed: 0x2f5 };
      if (environment.builder === "underwater_reef") buildUnderwaterReef(ctx);
      else if (environment.builder === "space_void") buildSpaceVoid(ctx);
      else if (environment.builder === "micro_world") buildMicroWorld(ctx);
      else buildCrossSection(ctx);
      break;
    }

    case "planet_surface": {
      const regolithMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x9a3412 }, styleParams),
      );
      const craterRimMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x7c2d12 }, styleParams),
      );
      const horizonMesaMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x431407 }, styleParams),
      );

      const surface = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(46, 46, 0.2, 32)),
        regolithMat,
      );
      surface.position.set(0, -0.1, 0);
      surface.receiveShadow = true;
      root.add(surface);

      const craterRing = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(4.8, 0.24, 10, 32)),
        craterRimMat,
      );
      craterRing.rotation.x = Math.PI * 0.5;
      craterRing.position.set(0.5, -0.06, -1.6);
      craterRing.receiveShadow = true;
      root.add(craterRing);

      const mesaGeo = pool.track(new THREE.CylinderGeometry(4.2, 7.6, 4.8, 8));
      for (const [mx, mz, sc] of [
        [-14, -24, 1.0],
        [11, -27, 1.3],
        [-2, -35, 1.6],
      ] as const) {
        const mesa = new THREE.Mesh(mesaGeo, horizonMesaMat);
        mesa.position.set(mx, 2.1 * sc, mz);
        mesa.scale.setScalar(sc);
        root.add(mesa);
      }
      break;
    }

    case "forest_clearing": {
      const isCinema = stylePack.manifest.id === "cinema-3d";
      const mossGroundMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x166534 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(mossGroundMat, "meadow_grass", 14, 14, {
          tintOverrideHex: 0xdff4d2,
          pool,
        });
      }
      const dirtPadMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x78350f }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(dirtPadMat, "gravel_ballast", 3, 3, {
          tintOverrideHex: 0xb99a7a,
          pool,
        });
      }
      const trunkMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x451a03 }, styleParams),
      );
      const canopyMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: environment.weather === "autumn_leaves" ? 0xb4441e : environment.weather === "snow" ? 0x5b7a6a : 0x14532d }, styleParams),
      );

      const floor = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(36, 36, 0.2, 28)),
        mossGroundMat,
      );
      floor.position.set(0, -0.1, 0);
      floor.receiveShadow = true;
      root.add(floor);

      const clearing = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(3.2, 3.5, 0.03, 24)),
        dirtPadMat,
      );
      clearing.position.set(0, 0.01, -0.5);
      clearing.receiveShadow = true;
      root.add(clearing);

      const forestGrass = buildInstancedMeadowGrass({
        count: 280,
        centerX: 0,
        centerZ: -0.4,
        radiusX: 4.8,
        radiusZ: 3.8,
        seed: 73,
        tintHex: 0x2d6a3e,
        stylePack,
        styleParams,
        pool,
      });
      root.add(forestGrass);

      const trunkGeo = pool.track(new THREE.CylinderGeometry(0.14, 0.25, 3.4, 12));
      const crownGeo = pool.track(new THREE.IcosahedronGeometry(1.38, 2));
      const cPos = crownGeo.attributes.position!;
      for (let vi = 0; vi < cPos.count; vi += 1) {
        const vx = cPos.getX(vi);
        const vy = cPos.getY(vi);
        const vz = cPos.getZ(vi);
        const lump = 1 + 0.18 * Math.sin(vx * 3.1 + vy * 2.7) * Math.cos(vz * 3.3 - vy * 2.1);
        cPos.setXYZ(vi, vx * lump * 1.12, vy * lump * 0.86, vz * lump * 1.08);
      }
      crownGeo.computeVertexNormals();
      const canopyLightMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: environment.weather === "autumn_leaves" ? 0xd9862b : environment.weather === "snow" ? 0x7d9688 : 0x256c3a }, styleParams),
      );
      for (const { x: tx, z: tz, i } of forestTreeLayout()) {
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.set(tx, 1.7, tz);
        const crown = new THREE.Mesh(crownGeo, i % 2 === 0 ? canopyMat : canopyLightMat);
        crown.position.set(tx, 3.65, tz);
        const topTuft = new THREE.Mesh(crownGeo, canopyLightMat);
        topTuft.scale.set(0.66, 0.58, 0.66);
        topTuft.position.set(tx + (i % 2 === 0 ? 0.35 : -0.35), 4.45, tz + 0.2);
        root.add(trunk, crown, topTuft);
      }

      // Layered distant forest mountain backdrop preventing pitch-black horizon void
      const distantRidgeMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x1e293b }, styleParams),
      );
      const ridgeGeo = pool.track(new THREE.ConeGeometry(16, 11, 7));
      for (let mi = -2; mi <= 2; mi += 1) {
        const m = new THREE.Mesh(ridgeGeo, distantRidgeMat);
        m.position.set(mi * 15, 4.2, -34 - Math.abs(mi) * 4);
        m.scale.set(1.4, 0.85 + (Math.abs(mi) % 2) * 0.3, 0.55);
        root.add(m);
      }
      break;
    }

    case "valley_corridor": {
      // reference-grade 120m Persistent Country Valley Corridor:
      // Gravel road down X=0, timber bridge across shimmering stream at Z=-14, lush meadow banks,
      // instanced grass + wildflowers, layered pines & golden autumn birches, distant hillside village & mountains!
      const isCinema = stylePack.manifest.id === "cinema-3d";
      const isAutumn = environment.lightMood === "golden_hour" || environment.lightMood === "dusk";
      const meadowMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: isAutumn ? 0x6f9c42 : 0x5ca143 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(meadowMat, "meadow_grass", 24, 24, {
          tintOverrideHex: isAutumn ? 0xebdea6 : 0xffffff,
          pool,
        });
      }
      const hillMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: isAutumn ? 0x588234 : 0x4b8a39 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(hillMat, "meadow_grass", 12, 12, {
          tintOverrideHex: isAutumn ? 0xd9cb8f : 0xeef8e6,
          pool,
        });
      }
      const roadMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xb89f7d }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(roadMat, "gravel_ballast", 2, 42, {
          tintOverrideHex: 0xdec8aa,
          pool,
        });
      }
      const vergeMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x9c8464 }, styleParams),
      );
      const timberMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x7c5334 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(timberMat, "wood_planks", 2, 3, {
          tintOverrideHex: 0xdfb992,
          pool,
        });
      }
      const streamWaterMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0x2a7ea8, opacity: 0.86 }, styleParams),
      );
      const trunkMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x573b26 }, styleParams),
      );
      const pineDarkMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0x265934 }, styleParams),
      );
      const pineMidMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: isAutumn ? 0xd98a2b : 0x3a7a42 }, styleParams),
      );
      const ridgeFarMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0x5d728a }, styleParams),
      );

      // Sweeping 140m valley meadow ground
      const ground = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(140, 140)), meadowMat);
      ground.rotation.x = -Math.PI * 0.5;
      ground.position.set(0, -0.02, -16);
      ground.receiveShadow = true;
      root.add(ground);

      // Central gravel country road along Z = -70..+40
      const road = new THREE.Mesh(pool.track(new THREE.BoxGeometry(4.6, 0.04, 114)), roadMat);
      road.position.set(0, 0.0, -15);
      road.receiveShadow = true;
      root.add(road);

      // Subtle tire ruts / verge strips framing the road
      const rutGeo = pool.track(new THREE.BoxGeometry(0.48, 0.015, 114));
      for (const rx of [-1.05, 1.05]) {
        const rut = new THREE.Mesh(rutGeo, vergeMat);
        rut.position.set(rx, 0.02, -15);
        rut.receiveShadow = true;
        root.add(rut);
      }

      // Cross-valley stream at Z = -14.3 with timber deck bridge + stone abutments
      const streamPlane = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(120, 4.6)), streamWaterMat);
      streamPlane.rotation.x = -Math.PI * 0.5;
      streamPlane.position.set(0, -0.005, -14.3);
      root.add(streamPlane);

      const bridgeDeck = new THREE.Mesh(pool.track(new THREE.BoxGeometry(5.2, 0.14, 5.8)), timberMat);
      bridgeDeck.position.set(0, 0.06, -14.3);
      bridgeDeck.castShadow = true;
      bridgeDeck.receiveShadow = true;
      root.add(bridgeDeck);

      const railGeo = pool.track(new THREE.BoxGeometry(0.16, 0.62, 5.8));
      for (const side of [-2.45, 2.45]) {
        const rail = new THREE.Mesh(railGeo, timberMat);
        rail.position.set(side, 0.42, -14.3);
        rail.castShadow = true;
        root.add(rail);
      }

      // Instanced meadow grass tufts flanking both sides of the corridor
      const westGrass = buildInstancedMeadowGrass({
        count: 560,
        centerX: -7.2,
        centerZ: -12,
        radiusX: 5.5,
        radiusZ: 28,
        seed: 101,
        tintHex: 0x4b8736,
        stylePack,
        styleParams,
        pool,
      });
      const eastGrass = buildInstancedMeadowGrass({
        count: 560,
        centerX: 7.2,
        centerZ: -12,
        radiusX: 5.5,
        radiusZ: 28,
        seed: 202,
        tintHex: 0x4b8736,
        stylePack,
        styleParams,
        pool,
      });
      root.add(westGrass, eastGrass);

      // Layered stylized tiered pines & autumn trees framing the valley corridor
      const trunkGeo = pool.track(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 8));
      const tier1Geo = pool.track(new THREE.ConeGeometry(1.45, 2.6, 8));
      const tier2Geo = pool.track(new THREE.ConeGeometry(1.08, 2.1, 8));
      const tier3Geo = pool.track(new THREE.ConeGeometry(0.72, 1.5, 8));
      for (const { x: tx, z: tz, sc, i: ti } of valleyTreeLayout()) {
        const treeGroup = new THREE.Group();
        treeGroup.position.set(tx, 0, tz);
        treeGroup.scale.setScalar(sc);
        const tr = new THREE.Mesh(trunkGeo, trunkMat);
        tr.position.y = 1.1;
        tr.castShadow = true;
        const cMat = ti % 3 === 0 ? pineMidMat : pineDarkMat;
        const t1 = new THREE.Mesh(tier1Geo, cMat);
        t1.position.y = 2.6;
        t1.castShadow = true;
        const t2 = new THREE.Mesh(tier2Geo, cMat);
        t2.position.y = 3.9;
        t2.castShadow = true;
        const t3 = new THREE.Mesh(tier3Geo, cMat);
        t3.position.y = 5.0;
        treeGroup.add(tr, t1, t2, t3);
        root.add(treeGroup);
      }

      // Rolling side hillsides & distant alpine mountain silhouettes (wide 30m+ clear valley floor!)
      const hillGeo = pool.track(new THREE.SphereGeometry(18, 20, 12));
      for (const [hx, hz, sx, sy] of [
        [-38, -10, 1.15, 0.35],
        [39, -14, 1.2, 0.38],
        [-40, -42, 1.35, 0.55],
        [41, -46, 1.3, 0.52],
      ] as const) {
        const h = new THREE.Mesh(hillGeo, hillMat);
        h.scale.set(sx, sy, 1.2);
        h.position.set(hx, -2.2, hz);
        h.receiveShadow = true;
        root.add(h);
      }

      // Distant village houses & church steeple along the far ridge (z = -58)
      const houseMat = pool.track(stylePack.createMaterial("paper", { tintHex: 0xf5efe6 }, styleParams));
      const tileRoofMat = pool.track(stylePack.createMaterial("paper", { tintHex: 0xc2410c }, styleParams));
      for (const [vx, vz] of [
        [-8.5, -56],
        [-4.2, -59],
        [6.8, -57],
      ] as const) {
        const body = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.6, 2.0, 2.2)), houseMat);
        body.position.set(vx, 1.0, vz);
        const roof = new THREE.Mesh(pool.track(new THREE.ConeGeometry(2.1, 1.35, 4)), tileRoofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.position.set(vx, 2.65, vz);
        root.add(body, roof);
      }

      const mtnGeo = pool.track(new THREE.ConeGeometry(26, 22, 6));
      for (const [mx, mz, sc] of [
        [-34, -84, 1.2],
        [-4, -92, 1.45],
        [30, -86, 1.15],
      ] as const) {
        const mtn = new THREE.Mesh(mtnGeo, ridgeFarMat);
        mtn.position.set(mx, 8.5 * sc, mz);
        mtn.scale.set(sc * 1.4, sc, sc * 0.55);
        root.add(mtn);
      }
      break;
    }

    case "railway_pass": {
      // reference-grade 360m Living Alpine Double-Track Railway Corridor:
      // Textured meadow rolling hills, gravel ballast embankments, weathered timber ties & twin steel rails,
      // plank-built Timber Depot Station Cabin w/ shingle roof, glowing windows, crates & barrels,
      // catenary sagging telegraph wires, 68 lush multi-puff wind-swaying autumn/pine trees, boulders & meadow grass!
      const isCinema = stylePack.manifest.id === "cinema-3d";
      const isWinter =
        environment.lightMood === "foggy_blue" || environment.lightMood === "overcast_storm";

      const terrainMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: isWinter ? 0xe2e8f0 : 0x5c9640 }, styleParams),
      );
      if (isCinema && !isWinter) {
        applyStylizedPbrToMaterial(terrainMat, "meadow_grass", 42, 42, {
          bumpMultiplier: 1.15,
          tintOverrideHex:
            environment.lightMood === "golden_hour" ? 0xf6e6b4 : 0xffffff,
          pool,
        });
      }

      const ballastMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x78716c }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(ballastMat, "gravel_ballast", 2, 58, {
          bumpMultiplier: 1.35,
          tintOverrideHex: 0xe6e0d8,
          pool,
        });
      }

      const tieMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x5c3d28 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(tieMat, "wood_planks", 1, 1, {
          tintOverrideHex: 0xa47c5b,
          pool,
        });
      }

      const steelMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xdbe4ee }, styleParams),
      );
      const darkIronMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x2a303a }, styleParams),
      );
      const platformMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x8f6440 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(platformMat, "wood_planks", 2, 6, {
          bumpMultiplier: 1.15,
          tintOverrideHex: 0xeed4b4,
          pool,
        });
      }
      const cabinWallMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0xa37146 }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(cabinWallMat, "wood_planks", 3, 2, {
          tintOverrideHex: 0xf4dcbe,
          pool,
        });
      }
      const roofShingleMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x7c3d2d }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(roofShingleMat, "roof_shingles", 4, 3, {
          bumpMultiplier: 1.25,
          tintOverrideHex: 0xf5e2d8,
          pool,
        });
      }
      const trimCreamMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xf8f3e8 }, styleParams),
      );
      const warmWindowMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0xffd584, emissiveIntensity: 1.25 },
          styleParams,
        ),
      );
      const poleMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x4f3826 }, styleParams),
      );
      const rockMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x82878c }, styleParams),
      );
      if (isCinema) {
        applyStylizedPbrToMaterial(rockMat, "gravel_ballast", 2, 2, {
          tintOverrideHex: 0xd0d4d8,
          pool,
        });
      }

      // 1. Wide 360×360m Sculpted Rolling Valley Floor (flat inside track/depot corridor, organic foothills outside!)
      const floorGeo = pool.track(new THREE.PlaneGeometry(360, 360, 56, 56));
      floorGeo.rotateX(-Math.PI * 0.5);
      const fPos = floorGeo.attributes.position!;
      for (let vi = 0; vi < fPos.count; vi += 1) {
        const vx = fPos.getX(vi);
        const vz = fPos.getZ(vi) - 20;
        // Keep central railway & west depot flat so tracks, cabin, props & actors sit 100% flush
        const corridorClear =
          vx > -14.5 && vx < 7.2 && vz > -88 && vz < 48
            ? 0
            : Math.min(1, Math.max(0, (Math.abs(vx) - 8.5) / 26));
        const hillLift =
          corridorClear *
          corridorClear *
          (6.5 +
            Math.sin(vz * 0.055 + vx * 0.028) * 3.8 +
            Math.cos(vz * 0.11 - vx * 0.045) * 2.2 +
            Math.min(18, Math.max(0, (Math.abs(vx) - 34) * 0.16)));
        fPos.setY(vi, -0.02 + hillLift);
      }
      floorGeo.computeVertexNormals();
      const valleyFloor = new THREE.Mesh(floorGeo, terrainMat);
      valleyFloor.position.set(0, 0, -20);
      valleyFloor.receiveShadow = true;
      root.add(valleyFloor);

      // 2. Twin Sloped Gravel Ballast Beds, 190 Weathered Timber Ties & Gleaming Steel Rails along Z = -95..+55
      const ballastShape = new THREE.Shape();
      ballastShape.moveTo(-1.42, 0);
      ballastShape.lineTo(1.42, 0);
      ballastShape.lineTo(1.12, 0.12);
      ballastShape.lineTo(-1.12, 0.12);
      ballastShape.closePath();
      const ballastGeo = pool.track(
        new THREE.ExtrudeGeometry(ballastShape, {
          depth: 150,
          bevelEnabled: false,
          steps: 1,
        }),
      );
      ballastGeo.translate(0, 0, -95);
      const railBarGeo = pool.track(new THREE.BoxGeometry(0.085, 0.085, 150));
      const tieGeo = pool.track(new THREE.BoxGeometry(1.88, 0.065, 0.22));
      const railPlateGeo = pool.track(new THREE.BoxGeometry(0.16, 0.02, 0.2));

      for (const trackX of [-1.65, 1.65]) {
        const bed = new THREE.Mesh(ballastGeo, ballastMat);
        bed.position.set(trackX, 0.0, 0);
        bed.receiveShadow = true;
        root.add(bed);
        for (const rOff of [-0.58, 0.58]) {
          const rail = new THREE.Mesh(railBarGeo, steelMat);
          rail.position.set(trackX + rOff, 0.162, -20);
          rail.castShadow = true;
          rail.receiveShadow = true;
          root.add(rail);
        }
        const tieCount = 186;
        const tiesInst = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
        tiesInst.receiveShadow = true;
        tiesInst.castShadow = true;
        pool.track({ dispose: () => tiesInst.dispose() });
        const platesInst = new THREE.InstancedMesh(railPlateGeo, darkIronMat, tieCount * 2);
        pool.track({ dispose: () => platesInst.dispose() });
        const dm = new THREE.Object3D();
        const tieTone = new THREE.Color();
        for (let k = 0; k < tieCount; k += 1) {
          const tz = -94 + k * 0.8;
          dm.position.set(trackX, 0.125, tz);
          dm.rotation.set(0, ((k * 17) % 5 - 2) * 0.008, 0);
          dm.scale.set(1, 1, 1);
          dm.updateMatrix();
          tiesInst.setMatrixAt(k, dm.matrix);
          const shade = 0.88 + ((k * 37) % 10) * 0.022;
          tieTone.setRGB(shade, shade * 0.96, shade * 0.92);
          tiesInst.setColorAt(k, tieTone);

          for (let p = 0; p < 2; p += 1) {
            dm.position.set(trackX + (p === 0 ? -0.58 : 0.58), 0.158, tz);
            dm.rotation.set(0, 0, 0);
            dm.updateMatrix();
            platesInst.setMatrixAt(k * 2 + p, dm.matrix);
          }
        }
        tiesInst.instanceMatrix.needsUpdate = true;
        if (tiesInst.instanceColor) tiesInst.instanceColor.needsUpdate = true;
        platesInst.instanceMatrix.needsUpdate = true;
        root.add(tiesInst, platesInst);
      }

      // 3. Full reference-short Plank-Built Timber Station Depot & Cabin (`x = -5.4..-11.8, z = -5..+7`)
      const depotDeck = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(3.8, 0.42, 12.6)),
        platformMat,
      );
      depotDeck.position.set(-5.1, 0.21, 1.0);
      depotDeck.castShadow = true;
      depotDeck.receiveShadow = true;
      root.add(depotDeck);

      // Timber edge curb beam + 2 wide steps facing tracks (`x = -3.12`)
      const curbBeam = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.16, 0.1, 12.7)),
        poleMat,
      );
      curbBeam.position.set(-3.24, 0.42, 1.0);
      curbBeam.castShadow = true;
      root.add(curbBeam);

      const stepGeo = pool.track(new THREE.BoxGeometry(0.28, 0.14, 2.2));
      for (const [sx, sy] of [
        [-3.06, 0.21],
        [-2.82, 0.07],
      ] as const) {
        const st = new THREE.Mesh(stepGeo, platformMat);
        st.position.set(sx, sy, 3.8);
        st.castShadow = true;
        st.receiveShadow = true;
        root.add(st);
      }

      // Rustic back safety railing along west edge of deck (`x = -6.88`)
      const postGeo = pool.track(new THREE.BoxGeometry(0.12, 1.02, 0.12));
      for (let rz = -4.8; rz <= 6.8; rz += 2.3) {
        const post = new THREE.Mesh(postGeo, poleMat);
        post.position.set(-6.88, 0.92, rz);
        post.castShadow = true;
        root.add(post);
      }
      const fenceBarGeo = pool.track(new THREE.BoxGeometry(0.08, 0.09, 11.9));
      for (const ry of [1.34, 0.94]) {
        const bar = new THREE.Mesh(fenceBarGeo, poleMat);
        bar.position.set(-6.88, ry, 1.0);
        bar.castShadow = true;
        root.add(bar);
      }

      // Charming Alpine Wooden Depot Station Cabin behind platform (`x = -9.6, z = 1.2`)
      const cabinGroup = new THREE.Group();
      cabinGroup.position.set(RAILWAY_CABIN.x, 0, RAILWAY_CABIN.z);
      const cabinBody = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(4.2, 3.1, 6.8)),
        cabinWallMat,
      );
      cabinBody.position.set(0, 1.75, 0);
      cabinBody.castShadow = true;
      cabinBody.receiveShadow = true;
      cabinGroup.add(cabinBody);

      // Pitched gabled shingle roof (extruded triangle)
      const roofShape = new THREE.Shape();
      roofShape.moveTo(-2.7, 0);
      roofShape.lineTo(2.7, 0);
      roofShape.lineTo(0, 1.75);
      roofShape.closePath();
      const roofGeo = pool.track(
        new THREE.ExtrudeGeometry(roofShape, { depth: 7.7, bevelEnabled: false }),
      );
      roofGeo.translate(0, 3.22, -3.85);
      const cabinRoof = new THREE.Mesh(roofGeo, roofShingleMat);
      cabinRoof.castShadow = true;
      cabinRoof.receiveShadow = true;
      cabinGroup.add(cabinRoof);

      // Front porch canopy extending over platform edge + 3 timber porch columns
      const canopy = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(2.4, 0.16, 6.6)),
        roofShingleMat,
      );
      canopy.position.set(2.9, 2.85, 0);
      canopy.rotation.z = -0.18;
      canopy.castShadow = true;
      cabinGroup.add(canopy);

      const porchPostGeo = pool.track(new THREE.CylinderGeometry(0.08, 0.09, 2.55, 10));
      for (const pz of [-2.8, 0, 2.8]) {
        const pp = new THREE.Mesh(porchPostGeo, poleMat);
        pp.position.set(3.85, 1.5, pz);
        pp.castShadow = true;
        cabinGroup.add(pp);
      }

      // Warm glowing station windows + crisp white frames + timber front door
      const winFrameGeo = pool.track(new THREE.BoxGeometry(0.12, 0.96, 1.08));
      const winPaneGeo = pool.track(new THREE.BoxGeometry(0.15, 0.78, 0.9));
      for (const wz of [-1.85, 1.85]) {
        const wf = new THREE.Mesh(winFrameGeo, trimCreamMat);
        wf.position.set(2.1, 1.92, wz);
        const wp = new THREE.Mesh(winPaneGeo, warmWindowMat);
        wp.position.set(2.11, 1.92, wz);
        cabinGroup.add(wf, wp);
      }
      const doorMesh = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.12, 1.95, 1.02)),
        poleMat,
      );
      doorMesh.position.set(2.1, 1.4, 0);
      cabinGroup.add(doorMesh);

      // Stone chimney + warm station sign fascia board
      const chimney = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.68, 1.7, 0.68)),
        rockMat,
      );
      chimney.position.set(-0.9, 4.45, -1.6);
      chimney.castShadow = true;
      const signBoard = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.12, 0.44, 3.1)),
        trimCreamMat,
      );
      signBoard.position.set(4.02, 2.84, 0);
      cabinGroup.add(chimney, signBoard);
      root.add(cabinGroup);

      // Lived-in cargo crates, iron-hooped barrels & warm vintage platform lantern
      const crateGeo = pool.track(new THREE.BoxGeometry(0.76, 0.76, 0.76));
      for (const [cx, cy, cz, ry] of [
        [-5.7, 0.8, 5.7, 0.14],
        [-5.55, 1.56, 5.82, -0.22],
        [-6.15, 0.8, 4.85, 0.35],
        [-5.85, 0.8, -4.1, -0.18],
      ] as const) {
        const cr = new THREE.Mesh(crateGeo, cabinWallMat);
        cr.position.set(cx, cy, cz);
        cr.rotation.y = ry;
        cr.castShadow = true;
        cr.receiveShadow = true;
        root.add(cr);
      }
      const barrelGeo = pool.track(new THREE.CylinderGeometry(0.3, 0.28, 0.84, 14));
      const hoopGeo = pool.track(new THREE.TorusGeometry(0.305, 0.018, 6, 16));
      for (const [bx, bz] of [
        [-4.7, 6.05],
        [-4.5, 5.35],
        [-5.25, -4.45],
      ] as const) {
        const br = new THREE.Mesh(barrelGeo, platformMat);
        br.position.set(bx, 0.84, bz);
        br.castShadow = true;
        root.add(br);
        for (const hy of [0.64, 1.04]) {
          const hp = new THREE.Mesh(hoopGeo, darkIronMat);
          hp.rotation.x = Math.PI * 0.5;
          hp.position.set(bx, hy, bz);
          root.add(hp);
        }
      }
      // Vintage glowing station lantern post at north corner of platform
      const lampPost = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.055, 0.08, 2.75, 10)),
        darkIronMat,
      );
      lampPost.position.set(-3.75, 1.78, -4.45);
      lampPost.castShadow = true;
      const lampGlobe = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.22, 14, 12)),
        warmWindowMat,
      );
      lampGlobe.position.set(-3.75, 3.22, -4.45);
      const lampCap = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.32, 0.22, 12)),
        darkIronMat,
      );
      lampCap.position.set(-3.75, 3.45, -4.45);
      root.add(lampPost, lampGlobe, lampCap);

      // 4. Telegraph Poles along East Embankment + Ceramic Insulators + Sagging Catenary Wires!
      const tpGeo = pool.track(new THREE.CylinderGeometry(0.07, 0.1, 4.8, 10));
      const crossGeo = pool.track(new THREE.BoxGeometry(1.24, 0.09, 0.09));
      const insulatorGeo = pool.track(new THREE.CylinderGeometry(0.04, 0.045, 0.1, 8));
      const wireMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x1e2430 }, styleParams),
      );
      const poleZList: number[] = [];
      for (let pz = -72; pz <= 36; pz += 12) {
        poleZList.push(pz);
        const tp = new THREE.Mesh(tpGeo, poleMat);
        tp.position.set(5.1, 2.4, pz);
        tp.castShadow = true;
        const cr = new THREE.Mesh(crossGeo, poleMat);
        cr.position.set(5.1, 4.32, pz);
        cr.castShadow = true;
        const insL = new THREE.Mesh(insulatorGeo, trimCreamMat);
        insL.position.set(4.62, 4.41, pz);
        const insR = new THREE.Mesh(insulatorGeo, trimCreamMat);
        insR.position.set(5.58, 4.41, pz);
        root.add(tp, cr, insL, insR);
      }
      // Sagging catenary telegraph wires pole-to-pole
      for (let pi = 0; pi < poleZList.length - 1; pi += 1) {
        const z0 = poleZList[pi]!;
        const z1 = poleZList[pi + 1]!;
        const zMid = (z0 + z1) * 0.5;
        for (const wx of [4.62, 5.58]) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(wx, 4.42, z0),
            new THREE.Vector3(wx, 3.96, zMid),
            new THREE.Vector3(wx, 4.42, z1),
          ]);
          const wireGeo = pool.track(new THREE.TubeGeometry(curve, 10, 0.016, 5, false));
          root.add(new THREE.Mesh(wireGeo, wireMat));
        }
      }

      // 5. Lush 68 Painterly Radial-Normal Storybook Foliage Trees (Zero Low-Poly Facets + Wind Sway!)
      const paletteHexes = isWinter
        ? [0x2a5443, 0x3b6957, 0xcbe0f2, 0xdbeafe, 0x204236]
        : [0xb04c28, 0xcc7b28, 0xd4a038, 0x56773c, 0x355836];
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
      const trunkGeo = pool.track(new THREE.CylinderGeometry(0.16, 0.28, 2.2, 10));
      const puffGeo = createPainterlyFoliageGeometry(pool, 1.0);

      const treeSpecs = railwayTreeLayout().map((t) => ({
        ...t,
        colIdx: (t.i * 3 + (t.side > 0 ? 1 : 0)) % foliageMats.length,
      }));

      const trunksInst = new THREE.InstancedMesh(trunkGeo, poleMat, treeSpecs.length);
      trunksInst.castShadow = true;
      trunksInst.receiveShadow = true;
      pool.track({ dispose: () => trunksInst.dispose() });

      const dm = new THREE.Object3D();
      const puffsByColor: Array<Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>> =
        foliageMats.map(() => []);

      for (let i = 0; i < treeSpecs.length; i += 1) {
        const t = treeSpecs[i]!;
        dm.position.set(t.x, t.y + 1.05 * t.sc, t.z);
        dm.rotation.set(0, i * 0.9, 0);
        dm.scale.set(t.sc, t.sc, t.sc);
        dm.updateMatrix();
        trunksInst.setMatrixAt(i, dm.matrix);

        // 5 lush overlapping stylized foliage puffs per tree!
        const cluster = puffsByColor[t.colIdx]!;
        const offsets = [
          [0, 2.95, 0, 1.38, 1.24, 1.35],
          [-0.78, 2.38, 0.35, 1.02, 0.88, 0.98],
          [0.76, 2.42, -0.32, 1.05, 0.9, 1.0],
          [0.12, 2.48, 0.72, 0.96, 0.85, 0.92],
          [-0.18, 3.82, -0.08, 0.88, 0.82, 0.88],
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
            ry: i * 1.1 + k * 0.7,
          });
        }
      }
      trunksInst.instanceMatrix.needsUpdate = true;
      root.add(trunksInst);

      // Wind-swaying canopy group (`updateHooks` makes the whole alpine forest gently breathe!)
      const swayCanopyGroup = new THREE.Group();
      swayCanopyGroup.name = "railway-sway-canopies";
      for (let ci = 0; ci < foliageMats.length; ci += 1) {
        const list = puffsByColor[ci]!;
        if (list.length === 0) continue;
        const inst = new THREE.InstancedMesh(puffGeo, foliageMats[ci]!, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        pool.track({ dispose: () => inst.dispose() });
        for (let k = 0; k < list.length; k += 1) {
          const p = list[k]!;
          dm.position.set(p.x, p.y, p.z);
          dm.rotation.set(0, p.ry, 0);
          dm.scale.set(p.sx, p.sy, p.sz);
          dm.updateMatrix();
          inst.setMatrixAt(k, dm.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        swayCanopyGroup.add(inst);
      }
      root.add(swayCanopyGroup);
      updateHooks.push((timeSec) => {
        swayCanopyGroup.position.x = Math.sin(timeSec * 1.35) * 0.045;
        swayCanopyGroup.rotation.z = Math.sin(timeSec * 1.35 + 0.5) * 0.004;
      });

      // 6. Instanced Meadow Grass Tufts & Alpine Boulders flanking the embankment
      const grassEast = buildInstancedMeadowGrass({
        count: 340,
        centerX: 6.4,
        centerZ: -16,
        radiusX: 3.4,
        radiusZ: 42,
        seed: 411,
        tintHex: isWinter ? 0x94a3b8 : 0x5c9640,
        stylePack,
        styleParams,
        pool,
      });
      const grassWest = buildInstancedMeadowGrass({
        count: 260,
        centerX: -7.8,
        centerZ: -26,
        radiusX: 3.8,
        radiusZ: 34,
        seed: 419,
        tintHex: isWinter ? 0x94a3b8 : 0x67a346,
        stylePack,
        styleParams,
        pool,
      });
      root.add(grassEast, grassWest);

      const boulderGeo = pool.track(new THREE.DodecahedronGeometry(0.65, 1));
      const bouldersInst = new THREE.InstancedMesh(boulderGeo, rockMat, 28);
      bouldersInst.castShadow = true;
      bouldersInst.receiveShadow = true;
      pool.track({ dispose: () => bouldersInst.dispose() });
      for (let bi = 0; bi < 28; bi += 1) {
        const side = bi % 2 === 0 ? 1 : -1;
        const bz = 22 - bi * 3.4;
        const bx = side * (side < 0 && bz > -8 && bz < 10 ? 12.6 : 4.2 + ((bi * 5) % 6) * 1.35);
        const bs = 0.55 + ((bi * 7) % 5) * 0.24;
        dm.position.set(bx, bs * 0.26, bz);
        dm.rotation.set(bi * 0.4, bi * 1.2, bi * 0.3);
        dm.scale.set(bs * 1.25, bs * 0.72, bs);
        dm.updateMatrix();
        bouldersInst.setMatrixAt(bi, dm.matrix);
      }
      bouldersInst.instanceMatrix.needsUpdate = true;
      root.add(bouldersInst);
      break;
    }

    case "editorial_cyclorama": {
      const cycMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xf8fafc }, styleParams),
      );
      const podiumMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const trimMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x94a3b8 }, styleParams),
      );

      const floor = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(48, 48)), cycMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.receiveShadow = true;
      root.add(floor);

      // Seamless curved studio sweep backdrop at z = -7.5m
      const curveSweep = new THREE.Mesh(
        pool.track(
          new THREE.CylinderGeometry(4.5, 4.5, 22, 16, 1, true, 0, Math.PI * 0.5),
        ),
        cycMat,
      );
      curveSweep.rotation.z = Math.PI * 0.5;
      curveSweep.rotation.x = Math.PI;
      curveSweep.position.set(0, 4.5, -4.5);
      curveSweep.receiveShadow = true;
      root.add(curveSweep);

      const backWall = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(22, 10)), cycMat);
      backWall.position.set(0, 9.0, -9.0);
      root.add(backWall);

      const stageDisc = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(2.6, 2.7, 0.03, 32)),
        podiumMat,
      );
      stageDisc.position.set(0, -0.01, -0.4);
      stageDisc.receiveShadow = true;
      const ring = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(2.65, 0.018, 8, 40)),
        trimMat,
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, 0.008, -0.4);
      root.add(stageDisc, ring);
      break;
    }

    case "whitebox_arena":
    default: {
      const gridMat = pool.track(createWhiteboxGridFloorMaterial());
      const floor = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(96, 96)), gridMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.receiveShadow = true;
      root.add(floor);

      // RAGE Crash-Test Studio architectural monoliths, International Orange chevrons & cyan blast glass
      const blockMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const accentMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xff4d00, emissiveIntensity: 1.35 }, styleParams),
      );
      const cyanGlassMat = pool.track(
        stylePack.createMaterial("glass", { tintHex: 0x38bdf8, opacity: 0.36 }, styleParams),
      );

      const pillarGeo = pool.track(new THREE.BoxGeometry(1.15, 4.0, 1.15));
      const stripeGeo = pool.track(new THREE.BoxGeometry(1.2, 0.2, 1.2));
      for (const x of [-4.2, 4.2]) {
        const pillar = new THREE.Mesh(pillarGeo, blockMat);
        pillar.position.set(x, 2.0, -5.8);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        const stripe = new THREE.Mesh(stripeGeo, accentMat);
        stripe.position.set(x, 3.3, -5.8);
        root.add(pillar, stripe);
      }

      const glassWall = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(3.6, 2.2, 0.08)),
        cyanGlassMat,
      );
      glassWall.position.set(0, 1.1, -4.8);
      root.add(glassWall);
      break;
    }
  }

  // Universal 3-Layer Depth Staging (`cueDepth` + `cueLight`):
  // 1) Far atmospheric sky sun/moon orb + soft halo disc (`fog: false`) on exterior stages
  // 2) Outer-edge foreground framing silhouettes (`|x| >= 2.65m`, `z >= +2.55m`) that add rich parallax
  //    without ever occluding center-stage subjects or `MathSafeZoneLinter` sightlines.
  if (
    stylePack.manifest.id !== "cinema-3d" &&
    environment.builder !== "interior_room" &&
    environment.builder !== "editorial_cyclorama" &&
    environment.builder !== "whitebox_arena"
  ) {
    const isWarmMood =
      environment.lightMood === "golden_hour" ||
      environment.lightMood === "dusk" ||
      environment.lightMood === "ember" ||
      environment.lightMood === "daylight";
    const orbHex = isWarmMood ? 0xfff3c4 : 0xe0f2fe;
    const sunX = -11 + environment.timeOfDay01 * 22;
    const sunY =
      environment.lightMood === "golden_hour" || environment.lightMood === "dusk" ? 7.8 : 12.6;

    const orbMat = pool.track(new THREE.MeshBasicMaterial({ color: orbHex, fog: false }));
    const haloMat = pool.track(
      new THREE.MeshBasicMaterial({
        color: orbHex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: false,
      }),
    );
    const orb = new THREE.Mesh(pool.track(new THREE.CircleGeometry(1.75, 28)), orbMat);
    orb.position.set(sunX, sunY, -38);
    const halo = new THREE.Mesh(pool.track(new THREE.CircleGeometry(4.4, 28)), haloMat);
    halo.position.set(sunX, sunY, -38.2);
    root.add(halo, orb);

    // Far hazy horizon ridge layer (`z = -42m`) dissolving smoothly into horizon fog
    const farRidgeMat = pool.track(
      stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
    );
    const farPeakGeo = pool.track(new THREE.ConeGeometry(11, 6.2, 6));
    for (const [rx, rz, sy] of [
      [-24, -42, 1.15],
      [-4, -45, 0.92],
      [19, -43, 1.28],
    ] as const) {
      const peak = new THREE.Mesh(farPeakGeo, farRidgeMat);
      peak.position.set(rx, 2.2 * sy, rz);
      peak.scale.set(1.65, sy, 0.7);
      root.add(peak);
    }
  }

  // Mount optional diegetic 3D signboards & volumetric god-rays declared on any environment!
  for (const sb of environment.signboards ?? []) {
    root.add(buildDiegeticSignboard3D(sb, pool));
  }
  if (environment.godRays?.enabled) {
    root.add(buildVolumetricGodRays(environment.godRays, pool));
  }

  // Near-camera outer-corner foreground framing rocks / posts (`cueDepth` plane 3). Kit-driven
  // films frame with the fitted camera, which these fixed rocks would block.
  if (
    !environment.worldKit &&
    environment.builder !== "whitebox_arena" &&
    environment.builder !== "editorial_cyclorama" &&
    environment.builder !== "railway_pass" &&
    environment.builder !== "valley_corridor"
  ) {
    const fgTint =
      environment.builder === "forest_clearing" || environment.builder === "open_horizon"
        ? 0x1e3a29
        : environment.builder === "interior_room"
          ? 0x2b1d14
          : 0x1e293b;
    const fgMat = pool.track(stylePack.createMaterial("stone", { tintHex: fgTint }, styleParams));
    const fgRockGeo = pool.track(new THREE.DodecahedronGeometry(0.46, 1));
    for (const [fx, fy, fz, sx, sy] of [
      [-2.85, -0.14, 2.85, 1.35, 0.78],
      [2.92, -0.18, 2.95, 1.45, 0.72],
    ] as const) {
      const fg = new THREE.Mesh(fgRockGeo, fgMat);
      fg.position.set(fx, fy, fz);
      fg.scale.set(sx, sy, 1.05);
      fg.castShadow = false;
      fg.receiveShadow = false;
      root.add(fg);
    }
  }

  return {
    root,
    wallBoxes: kitWallBoxes.length > 0 ? [...wallBoxes, ...kitWallBoxes] : wallBoxes,
    ...(updateHooks.length > 0
      ? {
          updateAt(timeSec: number) {
            for (const fn of updateHooks) fn(timeSec);
          },
        }
      : {}),
  };
}

export function buildCatalogPropObject(options: {
  propId: string;
  assetId: string;
  seed: number;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  preferProxy?: boolean;
  quality?: StyleQualityTier;
  pool: DisposablePool;
}): BuiltCatalogProp {
  const {
    propId,
    assetId,
    seed,
    stylePack,
    styleParams,
    preferProxy = false,
    quality = "ultra",
    pool,
  } = options;

  // Prefer pre-parsed synchronous Khronos glTF 2.0 (.glb) articulated asset template when available
  const glbTemplate = getOrParseCatalogGlbTemplate(assetId, preferProxy);
  if (glbTemplate) {
    const inst = instantiateArticulatedGlb({
      propId,
      template: glbTemplate,
      stylePack,
      styleParams,
      quality,
      pool,
    });
    return {
      id: propId,
      assetId,
      root: inst.root,
      jointIds: inst.jointIds,
      partIds: inst.partIds,
      getJointInitialValue: (jointId) => inst.getJointInitialValue(jointId),
      resetJoints: () => inst.resetJoints(),
      setJointValue: (jointId, value) => inst.setJointValue(jointId, value),
      resetParts: () => inst.resetParts(),
      setPartOverride: (partId, override) => inst.setPartOverride(partId, override),
      setExplode01: (explode01) => inst.setExplode01(explode01),
      setCutaway: (cutaway, centerHeightY) => inst.setCutaway(cutaway, centerHeightY),
      setXrayMode: (xray) => inst.setXrayMode?.(xray),
      recolorMatchingParts: (resolver) => inst.recolorMatchingParts?.(resolver),
      applyCharacterGouacheToonAndInk: (opts) => inst.applyCharacterGouacheToonAndInk?.(opts),
      getNodeWorldTransform: (nodeName) => inst.getNodeWorldTransform(nodeName),
      updateAt: (timeSec, travelM) => inst.updateAmbientAt(timeSec, seed, travelM ?? 0),
      isMovableNode: (node) => inst.isMovableNode?.(node) ?? true,
    };
  }

  const entry = findCatalogProp(assetId);
  const dims = entry?.dimensions ?? [0.4, 0.4, 0.4];

  const primaryMat = pool.track(
    stylePack.createMaterial(
      entry?.primaryRole ?? "wood",
      entry?.primaryTintHex !== undefined ? { tintHex: entry.primaryTintHex } : undefined,
      styleParams,
    ),
  );
  const secondaryMat = pool.track(
    stylePack.createMaterial(
      entry?.secondaryRole ?? "metal",
      entry?.secondaryTintHex !== undefined ? { tintHex: entry.secondaryTintHex } : undefined,
      styleParams,
    ),
  );

  const root = new THREE.Group();
  root.name = `prop-${propId}`;

  switch (assetId) {
    case "wooden-workbench": {
      const [w, h, d] = dims; // h = 0.86m exact surface lock
      const brassMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xd97706 }, styleParams),
      );
      const lampGlowMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0xfef08a, emissiveIntensity: 2.0 },
          styleParams,
        ),
      );

      const top = new THREE.Mesh(pool.track(new THREE.BoxGeometry(w, 0.075, d)), primaryMat);
      top.position.set(0, h - 0.0375, 0);
      top.castShadow = true;
      top.receiveShadow = true;
      root.add(top);

      // Under-table drawer apron + brass drawer pulls
      const apron = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w - 0.16, 0.14, d - 0.14)),
        primaryMat,
      );
      apron.position.set(0, h - 0.145, 0);
      apron.castShadow = true;
      root.add(apron);

      const pullGeo = pool.track(new THREE.BoxGeometry(0.11, 0.022, 0.03));
      for (const px of [-w * 0.22, w * 0.22]) {
        const pull = new THREE.Mesh(pullGeo, brassMat);
        pull.position.set(px, h - 0.145, (d - 0.14) * 0.5 + 0.016);
        root.add(pull);
      }

      // Lower stretcher shelf + 4 iron/wood legs
      const stretcher = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w - 0.2, 0.04, d - 0.22)),
        secondaryMat,
      );
      stretcher.position.set(0, 0.18, 0);
      root.add(stretcher);

      const legGeo = pool.track(new THREE.BoxGeometry(0.075, h - 0.075, 0.075));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, secondaryMat);
          leg.position.set(sx * (w * 0.5 - 0.08), (h - 0.075) * 0.5, sz * (d * 0.5 - 0.08));
          leg.castShadow = true;
          root.add(leg);
        }
      }

      // Warm brass gooseneck laboratory desk lamp on back-left corner (keeps center/right sockets clear!)
      const lampBase = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.075, 0.09, 0.028, 16)),
        brassMat,
      );
      lampBase.position.set(-w * 0.38, h + 0.014, -d * 0.28);
      const lampStem = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 10)),
        brassMat,
      );
      lampStem.position.set(-w * 0.36, h + 0.18, -d * 0.25);
      lampStem.rotation.z = -0.18;
      const lampHood = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.095, 0.14, 16)),
        brassMat,
      );
      lampHood.position.set(-w * 0.28, h + 0.32, -d * 0.2);
      lampHood.rotation.z = -0.65;
      const lampBulb = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.042, 10, 10)),
        lampGlowMat,
      );
      lampBulb.position.set(-w * 0.25, h + 0.28, -d * 0.2);
      root.add(lampBase, lampStem, lampHood, lampBulb);

      return { id: propId, assetId, root };
    }

    case "aqua-regia-jar": {
      const radius = dims[0] * 0.5;
      const h = dims[1];
      const goldMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xfbbf24 }, styleParams),
      );
      const labelMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xfef3c7 }, styleParams),
      );
      const lidMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x475569 }, styleParams),
      );

      //Glowing orange-amber aqua regia acid core + dissolving gold Nobel medallion inside
      const liquid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.84, radius * 0.84, h * 0.62, 20)),
        secondaryMat,
      );
      liquid.position.set(0, h * 0.33, 0);

      const submergedMedal = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, 0.018, 20)),
        goldMat,
      );
      submergedMedal.rotation.set(0.45, 0.2, 0.82);
      submergedMedal.position.set(0, h * 0.22, 0);

      // Clear apothecary glass vessel + shoulder collar + stopper + parchment chemical tag
      const jar = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius, radius * 0.96, h * 0.82, 24)),
        primaryMat,
      );
      jar.position.set(0, h * 0.42, 0);
      jar.castShadow = true;

      const neckRim = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(radius * 0.78, 0.014, 10, 22)),
        primaryMat,
      );
      neckRim.rotation.x = Math.PI * 0.5;
      neckRim.position.set(0, h * 0.85, 0);

      const lid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.74, radius * 0.68, h * 0.14, 20)),
        lidMat,
      );
      lid.position.set(0, h * 0.92, 0);

      const tag = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(radius * 1.15, h * 0.22, 0.012)),
        labelMat,
      );
      tag.position.set(0, h * 0.44, radius * 0.99);

      root.add(liquid, submergedMedal, jar, neckRim, lid, tag);
      return {
        id: propId,
        assetId,
        root,
        updateAt(timeSec: number) {
          submergedMedal.rotation.y = 0.2 + Math.sin(timeSec * 1.8) * 0.18;
        },
      };
    }

    case "gold-medal": {
      const standMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x1e1b4b }, styleParams),
      );
      const stand = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(dims[0] * 1.1, 0.04, dims[2] * 0.9)),
        standMat,
      );
      stand.position.set(0, 0.02, 0);

      const medal = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(dims[0] * 0.5, dims[0] * 0.5, dims[1], 28)),
        primaryMat,
      );
      medal.rotation.x = 0.95;
      medal.position.set(0, 0.075, 0.01);
      medal.castShadow = true;

      const rim = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(dims[0] * 0.48, 0.008, 10, 28)),
        primaryMat,
      );
      rim.rotation.x = 0.95 + Math.PI * 0.5;
      rim.position.set(0, 0.075, 0.01);

      root.add(stand, medal, rim);
      return { id: propId, assetId, root };
    }

    case "lab-shelf": {
      const [w, h, d] = dims;
      const amberMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0xf59e0b }, styleParams),
      );
      const cyanMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0x06b6d4 }, styleParams),
      );
      const sideGeo = pool.track(new THREE.BoxGeometry(0.06, h, d));
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(sideGeo, primaryMat);
        post.position.set(sx * (w * 0.5 - 0.03), h * 0.5, 0);
        post.castShadow = true;
        root.add(post);
      }
      const boardGeo = pool.track(new THREE.BoxGeometry(w - 0.06, 0.045, d));
      const flaskGeo = pool.track(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 14));
      for (let tier = 0; tier < 4; tier += 1) {
        const y = 0.36 + tier * 0.48;
        const board = new THREE.Mesh(boardGeo, primaryMat);
        board.position.set(0, y, 0);
        root.add(board);

        if (tier < 3) {
          for (let b = -2; b <= 2; b += 1) {
            const flask = new THREE.Mesh(
              flaskGeo,
              (b + tier) % 2 === 0 ? amberMat : cyanMat,
            );
            flask.position.set(b * 0.22, y + 0.13, 0);
            root.add(flask);
          }
        }
      }
      return { id: propId, assetId, root };
    }

    case "microscope": {
      const darkMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x0f172a }, styleParams),
      );
      const base = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 18)),
        darkMat,
      );
      base.position.set(0, 0.02, 0);
      const arm = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.024, 0.22, 8, 12)),
        primaryMat,
      );
      arm.position.set(0, 0.18, -0.05);
      arm.rotation.x = 0.22;
      const stagePlate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.13, 0.016, 0.13)),
        darkMat,
      );
      stagePlate.position.set(0, 0.16, 0.02);
      const tube = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.026, 0.032, 0.2, 14)),
        primaryMat,
      );
      tube.position.set(0, 0.31, 0.02);
      tube.rotation.x = -0.28;
      root.add(base, arm, stagePlate, tube);
      return { id: propId, assetId, root };
    }

    case "explosive-barrel": {
      const [w, h] = dims;
      const r = w * 0.5;
      const drum = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(r, r, h, 22)),
        primaryMat,
      );
      drum.position.set(0, h * 0.5, 0);
      drum.castShadow = true;
      const band = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(r * 1.02, r * 1.02, h * 0.22, 22)),
        secondaryMat,
      );
      band.position.set(0, h * 0.54, 0);
      const ribGeo = pool.track(new THREE.TorusGeometry(r * 1.01, 0.016, 8, 22));
      for (const ry of [h * 0.28, h * 0.76]) {
        const rib = new THREE.Mesh(ribGeo, primaryMat);
        rib.rotation.x = Math.PI * 0.5;
        rib.position.set(0, ry, 0);
        root.add(rib);
      }
      root.add(drum, band);
      return { id: propId, assetId, root };
    }

    case "street-barrier": {
      const [w, h, d] = dims;
      const lower = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.36, d)),
        primaryMat,
      );
      lower.position.set(0, h * 0.18, 0);
      lower.castShadow = true;
      const upper = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.64, d * 0.48)),
        primaryMat,
      );
      upper.position.set(0, h * 0.68, 0);
      upper.castShadow = true;
      const stripe = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.92, 0.14, d * 0.52)),
        secondaryMat,
      );
      stripe.position.set(0, h * 0.72, 0);
      root.add(lower, upper, stripe);
      return { id: propId, assetId, root };
    }

    case "oak-tree": {
      const barkMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x3f2e21 }, styleParams),
      );
      const leafDeepMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x243b1d }, styleParams),
      );
      const leafMidMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x365828 }, styleParams),
      );
      const leafLightMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x4d7335 }, styleParams),
      );

      const trunk = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.12, 0.23, 1.55, 12)),
        barkMat,
      );
      trunk.position.set(0, 0.775, 0);
      trunk.rotation.z = -0.06;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      root.add(trunk);

      const canopyPivot = new THREE.Group();
      canopyPivot.position.set(0, 1.38, 0);
      root.add(canopyPivot);

      // Diverging natural oak limbs extending over left bank and right lake
      const limbGeo = pool.track(new THREE.CylinderGeometry(0.048, 0.095, 1.18, 10));
      for (const [lx, ly, lz, rx, rz] of [
        [-0.46, 0.42, 0.14, 0.22, 0.68],
        [0.58, 0.38, -0.08, -0.15, -0.78],
        [0.12, 0.56, 0.34, 0.52, -0.18],
      ] as const) {
        const limb = new THREE.Mesh(limbGeo, barkMat);
        limb.position.set(lx, ly, lz);
        limb.rotation.set(rx, 0, rz);
        limb.castShadow = true;
        canopyPivot.add(limb);
      }

      const tuftGeo = pool.track(new THREE.IcosahedronGeometry(0.56, 2));
      const tPos = tuftGeo.attributes.position!;
      for (let vi = 0; vi < tPos.count; vi += 1) {
        const vx = tPos.getX(vi);
        const vy = tPos.getY(vi);
        const vz = tPos.getZ(vi);
        const f = 1 + 0.16 * Math.sin(vx * 6.8 + vy * 5.2) + 0.1 * Math.cos(vz * 7.4 - vx * 4.9);
        tPos.setXYZ(vi, vx * f, vy * f, vz * f);
      }
      tuftGeo.computeVertexNormals();
      const tufts: ReadonlyArray<[number, number, number, number, THREE.Material]> = [
        [0, 1.05, 0, 1.35, leafDeepMat],
        [-0.86, 0.72, 0.26, 0.96, leafMidMat],
        [-1.32, 0.58, 0.38, 0.68, leafLightMat],
        [0.98, 0.66, -0.14, 1.02, leafMidMat],
        [1.48, 0.48, 0.18, 0.72, leafLightMat],
        [0.24, 0.92, 0.58, 0.88, leafLightMat],
        [-0.35, 1.32, -0.22, 0.94, leafDeepMat],
      ];
      for (const [tx, ty, tz, sc, mat] of tufts) {
        const tuft = new THREE.Mesh(tuftGeo, mat);
        tuft.position.set(tx, ty, tz);
        tuft.scale.set(sc * 1.18, sc * 0.76, sc * 1.06);
        tuft.castShadow = true;
        tuft.receiveShadow = true;
        canopyPivot.add(tuft);
      }

      return {
        id: propId,
        assetId,
        root,
        updateAt(timeSec: number) {
          const sway = deterministicWave(timeSec, seed, 0.42, 7);
          canopyPivot.rotation.z = sway * 0.045;
          canopyPivot.rotation.x = deterministicWave(timeSec, seed, 0.31, 8) * 0.03;
        },
      };
    }

    case "rage-sedan": {
      const [w, h, d] = dims;
      const tireMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x0f172a }, styleParams),
      );
      const rimMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const headlightMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xe0f2fe, emissiveIntensity: 2.2 }, styleParams),
      );
      const taillightMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xff4d00, emissiveIntensity: 2.0 }, styleParams),
      );

      // Sculpted lower sports coupe chassis + sloped aerodynamic hood + glass greenhouse cabin
      const chassis = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.38, d)),
        primaryMat,
      );
      chassis.position.set(0, h * 0.36, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;

      const hoodSlope = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.94, h * 0.14, d * 0.34)),
        primaryMat,
      );
      hoodSlope.position.set(0, h * 0.56, d * 0.26);
      hoodSlope.rotation.x = 0.14;
      hoodSlope.castShadow = true;

      const roof = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.82, h * 0.07, d * 0.30)),
        primaryMat,
      );
      roof.position.set(0, h * 0.92, -d * 0.04);
      roof.castShadow = true;

      const cabinGlass = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.80, h * 0.33, d * 0.30)),
        secondaryMat,
      );
      cabinGlass.position.set(0, h * 0.73, -d * 0.04);

      const windshield = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.80, h * 0.38, 0.06)),
        secondaryMat,
      );
      windshield.position.set(0, h * 0.72, d * 0.15);
      windshield.rotation.x = -0.58;

      const rearGlass = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.78, h * 0.36, 0.06)),
        secondaryMat,
      );
      rearGlass.position.set(0, h * 0.72, -d * 0.23);
      rearGlass.rotation.x = 0.62;

      // LED headlights & wide RAGE tail-bar
      const hlGeo = pool.track(new THREE.BoxGeometry(0.32, 0.1, 0.06));
      for (const sx of [-1, 1]) {
        const hl = new THREE.Mesh(hlGeo, headlightMat);
        hl.position.set(sx * (w * 0.34), h * 0.42, d * 0.5 + 0.01);
        root.add(hl);
      }
      const tailBar = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.84, 0.09, 0.06)),
        taillightMat,
      );
      tailBar.position.set(0, h * 0.46, -d * 0.5 - 0.01);
      root.add(chassis, hoodSlope, cabinGlass, windshield, rearGlass, roof, tailBar);

      const wheelGeo = pool.track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20));
      wheelGeo.rotateZ(Math.PI * 0.5);
      const hubGeo = pool.track(new THREE.CylinderGeometry(0.21, 0.21, 0.255, 16));
      hubGeo.rotateZ(Math.PI * 0.5);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, tireMat);
          wheel.position.set(sx * (w * 0.48), 0.34, sz * (d * 0.31));
          wheel.castShadow = true;
          const hub = new THREE.Mesh(hubGeo, rimMat);
          hub.position.copy(wheel.position);
          root.add(wheel, hub);
        }
      }
      return { id: propId, assetId, root };
    }

    default: {
      const [w, h, d] = dims;
      const box = new THREE.Mesh(pool.track(new THREE.BoxGeometry(w, h, d)), primaryMat);
      box.position.set(0, h * 0.5, 0);
      box.castShadow = true;
      box.receiveShadow = true;
      root.add(box);
      return { id: propId, assetId, root };
    }
  }
}
