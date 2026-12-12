import type { MaterialRole } from "@mehan-studio/schema";
import {
  getProceduralSurfaceMaps,
  type StylePackDefinition,
  type StyleQualityTier,
} from "@mehan-studio/styles";
import * as THREE from "three";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";
import { parsePropMech, type PropMech, PropMechanismDriver } from "./PropMechanisms.js";
import { catalogGlbLibrary } from "./catalogGlbLibrary.js";

export interface ArticulatedJointSpec {
  id: string;
  type: "revolute" | "prismatic";
  axis: [number, number, number];
  min: number;
  max: number;
  initial: number;
  mimicJoint?: string;
  mimicRatio?: number;
}

export interface PartTransformOverride {
  rotateDeg?: [number, number, number];
  translate?: [number, number, number];
  scale?: [number, number, number];
  visible?: boolean;
  tintHex?: number;
}

export interface ParsedPracticalLightSpec {
  colorHex: number;
  intensity: number;
  distance: number;
}

export interface ParsedMaterialRoleSpec {
  role: MaterialRole;
  tintHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
  pbrAuthentic?: boolean;
  pbrBaseColorLinear?: [number, number, number];
  pbrRoughness?: number;
  pbrMetallic?: number;
  pbrClearcoat?: number;
  pbrClearcoatRoughness?: number;
  pbrIor?: number;
  pbrEmissiveLinear?: [number, number, number];
}

export interface TemplatePrimitiveData {
  meshCacheId: string;
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint16Array | Uint32Array | null;
  material: ParsedMaterialRoleSpec;
}

export interface TemplateNodeData {
  name: string;
  partId?: string;
  basePosition: [number, number, number];
  baseQuaternion: [number, number, number, number];
  baseScale: [number, number, number];
  castShadow: boolean;
  receiveShadow: boolean;
  explodeVec: [number, number, number];
  joint?: ArticulatedJointSpec;
  practicalLight?: ParsedPracticalLightSpec;
  /** A part that moves on its own (fan blades, wheels, a flag's cloth). */
  mech?: PropMech;
  primitives: TemplatePrimitiveData[];
  children: TemplateNodeData[];
}

export interface ParsedGlbTemplate {
  assetId: string;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  rootNodes: TemplateNodeData[];
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
  parts: readonly string[];
  frontYawOffsetDeg: number;
}

export interface PropCutawayConfig {
  enabled: boolean;
  axis: "x" | "y" | "z";
  offset: number;
}

export interface PropXrayBoundsConfig {
  min: [number, number, number];
  max: [number, number, number];
  boxGlowHex?: number;
  solidOutsideBounds?: boolean;
}

export interface PropXrayConfig {
  enabled: boolean;
  colorHex?: number;
  opacity?: number;
  highlightParts?: readonly string[];
  bounds?: PropXrayBoundsConfig;
}

export interface CharacterGouacheOptions {
  inkColorHex?: number;
  outlineThicknessM?: number;
  excludeNodeRegex?: RegExp;
}

export interface ArticulatedGlbInstance {
  id: string;
  assetId: string;
  root: THREE.Group;
  jointIds: readonly string[];
  partIds: readonly string[];
  getJointInitialValue(jointId: string): number;
  resetJoints(): void;
  setJointValue(jointId: string, value: number): void;
  resetParts(): void;
  setPartOverride(partId: string, override: PartTransformOverride): void;
  setExplode01(explode01: number): void;
  setCutaway(cutaway: PropCutawayConfig | undefined, centerHeightY: number): void;
  setXrayMode?(xray: PropXrayConfig | undefined): void;
  recolorMatchingParts?(resolver: (nodeName: string) => THREE.Color | null): void;
  applyCharacterGouacheToonAndInk?(options?: CharacterGouacheOptions): void;
  getNodeWorldTransform(
    nodeName: string,
  ): { position: THREE.Vector3; quaternion: THREE.Quaternion } | null;
  /** Ambient motion and self-moving parts at `timeSec`, `travelM` metres travelled by the prop. */
  updateAmbientAt(timeSec: number, seed: number, travelM?: number): void;
  /** Whether the prop has parts that move on their own. */
  hasMechanisms?: boolean;
  /** Nodes that move on their own (joints): anchors for batching rigid parts. */
  isMovableNode?(node: THREE.Object3D): boolean;
}

const VALID_ROLES = new Set<MaterialRole>([
  "skin",
  "fabric",
  "wood",
  "metal",
  "glass",
  "liquid",
  "stone",
  "paper",
  "emissive",
]);

const parsedTemplateCache = new Map<string, ParsedGlbTemplate>();
const externalGlbBytesRegistry = new Map<string, Uint8Array>();
const parsedProxyTemplateCache = new Map<string, ParsedGlbTemplate>();
const externalGlbProxyBytesRegistry = new Map<string, Uint8Array>();

function decodeBase64Sync(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(b64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binStr = atob(b64);
  const out = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    out[i] = binStr.charCodeAt(i);
  }
  return out;
}

/**
 * Registers or overrides a lightweight `LOD_PROXY` `.glb` binary for fast Draft viewport scrubbing.
 */
export function registerExternalGlbProxyBytes(
  assetId: string,
  proxyGlbBytes: Uint8Array,
): ParsedGlbTemplate {
  const copy = new Uint8Array(proxyGlbBytes.byteLength);
  copy.set(proxyGlbBytes);
  externalGlbProxyBytesRegistry.set(assetId, copy);
  const parsed = parseGlbToTemplateSync(copy, assetId);
  parsedProxyTemplateCache.set(assetId, parsed);
  return parsed;
}

/**
 * Registers or overrides a catalog/custom `.glb` asset binary at runtime (e.g. external `sand3d` `.glb` drops).
 */
export function registerExternalGlbBytes(
  assetId: string,
  glbBytes: Uint8Array,
  proxyGlbBytes?: Uint8Array,
): ParsedGlbTemplate {
  const copy = new Uint8Array(glbBytes.byteLength);
  copy.set(glbBytes);
  externalGlbBytesRegistry.set(assetId, copy);
  const parsed = parseGlbToTemplateSync(copy, assetId);
  parsedTemplateCache.set(assetId, parsed);
  if (proxyGlbBytes && proxyGlbBytes.byteLength >= 20) {
    registerExternalGlbProxyBytes(assetId, proxyGlbBytes);
  }
  return parsed;
}

type GlbProvider = { has(assetId: string): boolean; bytes(assetId: string): Uint8Array | undefined };
const glbProviders: GlbProvider[] = [];

/**
 * Adds a source of `.glb` assets made on demand (the Noun Kit compiles its recipes when a film
 * first asks for one). Lookups stay synchronous, so `renderAt` stays deterministic.
 */
export function registerGlbProvider(provider: GlbProvider): void {
  if (!glbProviders.includes(provider)) glbProviders.push(provider);
}

/** Registers a provider's asset on first use; true when one made it. */
function provideGlb(assetId: string): boolean {
  for (const p of glbProviders) {
    if (!p.has(assetId)) continue;
    const bytes = p.bytes(assetId);
    if (bytes && bytes.byteLength >= 20) {
      registerExternalGlbBytes(assetId, bytes);
      return true;
    }
  }
  return false;
}

export function hasRegisteredGlbAsset(assetId: string): boolean {
  return (
    glbProviders.some((p) => p.has(assetId)) ||
    externalGlbBytesRegistry.has(assetId) ||
    externalGlbProxyBytesRegistry.has(assetId) ||
    Object.prototype.hasOwnProperty.call(catalogGlbLibrary(), assetId)
  );
}

/**
 * Retrieves raw `.glb` binary bytes for a built-in catalog asset or registered external asset
 * (used by Custom Asset Foundry non-destructive part-to-joint forks).
 */
export function getRawGlbBytesForAssetSync(assetId: string): Uint8Array | undefined {
  if (!externalGlbBytesRegistry.has(assetId)) provideGlb(assetId);
  const ext = externalGlbBytesRegistry.get(assetId);
  if (ext) return ext;
  const b64 = catalogGlbLibrary()[assetId];
  if (b64) return decodeBase64Sync(b64);
  return externalGlbProxyBytesRegistry.get(assetId);
}

function sanitizeSand3dSegment(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

/**
 * Computes the canonical runtime asset key for a `prop.source` of `{ type: "sand3d" }`,
 * matching `@mehan-studio/pipeline`'s `computeSand3dRuntimeAssetId` 1:1.
 */
export function resolveSand3dRuntimeAssetId(source: {
  query: string;
  dataset?: string;
  entryId?: string;
}): string {
  if (source.dataset && source.entryId) {
    const ds = sanitizeSand3dSegment(source.dataset.replace(/^Sandflow\//i, ""));
    const eid = sanitizeSand3dSegment(source.entryId);
    return `sand3d--${ds}--${eid}`;
  }
  return `sand3d--q--${sanitizeSand3dSegment(source.query)}`;
}

/** Runtime key of an AI-written Sculta model: the same script always maps to the same model. */
export function resolveScultaRuntimeAssetId(source: { script: string }): string {
  const text = source.script.trim();
  let a = 0x811c9dc5;
  let b = 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return `sculta--${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`;
}

/** A prop whose model arrives at runtime (Sand3D or Sculta): its key, stand-in and fit. */
export interface ExternalPropAsset {
  runtimeId: string;
  /** The words that name it (the search or the noun). */
  hint: string;
  fallbackAssetId?: string;
  fitMaxDimM?: number;
}

export function externalPropAsset(
  source:
    | { type: "sand3d"; query: string; dataset?: string; entryId?: string; fallbackAssetId?: string; fitMaxDimM?: number }
    | { type: "sculta"; name: string; script: string; fallbackAssetId?: string; fitMaxDimM?: number }
    | { type: string },
): ExternalPropAsset | null {
  if (source.type === "sand3d") {
    const s = source as { query: string; dataset?: string; entryId?: string; fallbackAssetId?: string; fitMaxDimM?: number };
    return { runtimeId: resolveSand3dRuntimeAssetId(s), hint: `${s.query} ${s.entryId ?? ""}`.trim(), fallbackAssetId: s.fallbackAssetId, fitMaxDimM: s.fitMaxDimM };
  }
  if (source.type === "sculta") {
    const s = source as { name: string; script: string; fallbackAssetId?: string; fitMaxDimM?: number };
    return { runtimeId: resolveScultaRuntimeAssetId(s), hint: s.name, fallbackAssetId: s.fallbackAssetId, fitMaxDimM: s.fitMaxDimM };
  }
  return null;
}

export function getOrParseCatalogGlbTemplate(
  assetId: string,
  preferProxy = false,
): ParsedGlbTemplate | undefined {
  if (preferProxy) {
    const cachedProxy = parsedProxyTemplateCache.get(assetId);
    if (cachedProxy) return cachedProxy;
    const proxyBytes = externalGlbProxyBytesRegistry.get(assetId);
    if (proxyBytes) {
      const tpl = parseGlbToTemplateSync(proxyBytes, assetId);
      parsedProxyTemplateCache.set(assetId, tpl);
      return tpl;
    }
  }

  const cached = parsedTemplateCache.get(assetId);
  if (cached) return cached;

  const extBytes = externalGlbBytesRegistry.get(assetId);
  if (extBytes) {
    const tpl = parseGlbToTemplateSync(extBytes, assetId);
    parsedTemplateCache.set(assetId, tpl);
    return tpl;
  }

  const proxyFallback = externalGlbProxyBytesRegistry.get(assetId);
  if (proxyFallback) {
    const tpl = parseGlbToTemplateSync(proxyFallback, assetId);
    parsedProxyTemplateCache.set(assetId, tpl);
    return tpl;
  }

  const b64 = catalogGlbLibrary()[assetId];
  if (!b64) return provideGlb(assetId) ? parsedTemplateCache.get(assetId) : undefined;

  const bytes = decodeBase64Sync(b64);
  const tpl = parseGlbToTemplateSync(bytes, assetId);
  parsedTemplateCache.set(assetId, tpl);
  return tpl;
}

interface RawGltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}

interface RawGltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

function typeComponentCount(type: string): number {
  switch (type) {
    case "SCALAR":
      return 1;
    case "VEC2":
      return 2;
    case "VEC3":
      return 3;
    case "VEC4":
      return 4;
    case "MAT4":
      return 16;
    default:
      throw new Error(`Unsupported glTF accessor type '${type}'.`);
  }
}

function readFloatAccessor(
  accessor: RawGltfAccessor,
  views: RawGltfBufferView[],
  binChunk: Uint8Array,
): Float32Array {
  const numComps = typeComponentCount(accessor.type);
  const totalFloats = accessor.count * numComps;
  if (accessor.bufferView === undefined) {
    return new Float32Array(totalFloats);
  }
  const bv = views[accessor.bufferView];
  if (!bv) throw new Error(`Missing glTF bufferView ${accessor.bufferView}.`);

  const baseOffset = (bv.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const compBytes =
    accessor.componentType === 5126
      ? 4
      : accessor.componentType === 5123 || accessor.componentType === 5122
        ? 2
        : 1;
  const tightStride = numComps * compBytes;
  const stride = bv.byteStride ?? tightStride;
  const dv = new DataView(binChunk.buffer, binChunk.byteOffset, binChunk.byteLength);

  if (accessor.componentType === 5126 && stride === tightStride && baseOffset % 4 === 0) {
    const slice = binChunk.subarray(baseOffset, baseOffset + totalFloats * 4);
    const out = new Float32Array(totalFloats);
    out.set(new Float32Array(slice.buffer, slice.byteOffset, totalFloats));
    return out;
  }

  const out = new Float32Array(totalFloats);
  for (let i = 0; i < accessor.count; i += 1) {
    const elemOffset = baseOffset + i * stride;
    for (let c = 0; c < numComps; c += 1) {
      if (accessor.componentType === 5126) {
        out[i * numComps + c] = dv.getFloat32(elemOffset + c * 4, true);
      } else if (accessor.componentType === 5123) {
        out[i * numComps + c] = dv.getUint16(elemOffset + c * 2, true) / 65535;
      } else if (accessor.componentType === 5121) {
        out[i * numComps + c] = dv.getUint8(elemOffset + c) / 255;
      } else {
        throw new Error(`Unsupported float attribute componentType ${accessor.componentType}.`);
      }
    }
  }
  return out;
}

function readIndexAccessor(
  accessor: RawGltfAccessor,
  views: RawGltfBufferView[],
  binChunk: Uint8Array,
): Uint16Array | Uint32Array {
  if (accessor.bufferView === undefined) {
    throw new Error("Index accessor is missing bufferView.");
  }
  const bv = views[accessor.bufferView];
  if (!bv) throw new Error(`Missing index bufferView ${accessor.bufferView}.`);
  const baseOffset = (bv.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const dv = new DataView(binChunk.buffer, binChunk.byteOffset, binChunk.byteLength);

  if (accessor.componentType === 5121) {
    const stride = bv.byteStride ?? 1;
    const out = new Uint16Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = dv.getUint8(baseOffset + i * stride);
    }
    return out;
  }

  if (accessor.componentType === 5123) {
    const stride = bv.byteStride ?? 2;
    const out = new Uint16Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = dv.getUint16(baseOffset + i * stride, true);
    }
    return out;
  }

  if (accessor.componentType === 5125) {
    const stride = bv.byteStride ?? 4;
    const out = new Uint32Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = dv.getUint32(baseOffset + i * stride, true);
    }
    return out;
  }

  throw new Error(`Unsupported glTF index componentType ${accessor.componentType}.`);
}

function inferMaterialSpec(
  nodeExtras: Record<string, unknown> | undefined,
  rawMat: Record<string, unknown> | undefined,
  hasVertexColors = false,
): ParsedMaterialRoleSpec {
  const matExtras =
    rawMat && typeof rawMat.extras === "object" && rawMat.extras !== null
      ? (rawMat.extras as Record<string, unknown>)
      : undefined;

  const rawRole = (nodeExtras?.materialRole ?? matExtras?.materialRole) as string | undefined;
  const rawTint = (nodeExtras?.tintHex ?? matExtras?.tintHex) as number | undefined;
  const rawEmissive = (nodeExtras?.emissiveIntensity ?? matExtras?.emissiveIntensity) as
    | number
    | undefined;
  const rawOpacity = (nodeExtras?.opacity ?? matExtras?.opacity) as number | undefined;
  const rawFlat = Boolean(nodeExtras?.flatShading ?? matExtras?.flatShading);

  const pbr =
    rawMat && typeof rawMat.pbrMetallicRoughness === "object" && rawMat.pbrMetallicRoughness !== null
      ? (rawMat.pbrMetallicRoughness as Record<string, unknown>)
      : undefined;
  const emissiveFactor = Array.isArray(rawMat?.emissiveFactor)
    ? (rawMat.emissiveFactor as number[])
    : [0, 0, 0];
  const pbrEmissiveLinear: [number, number, number] | undefined =
    (emissiveFactor[0] ?? 0) + (emissiveFactor[1] ?? 0) + (emissiveFactor[2] ?? 0) > 0.01
      ? [
          Number(emissiveFactor[0] ?? 0),
          Number(emissiveFactor[1] ?? 0),
          Number(emissiveFactor[2] ?? 0),
        ]
      : undefined;

  if (rawRole && VALID_ROLES.has(rawRole as MaterialRole)) {
    const isAuthentic = matExtras?.pbrAuthentic === true;
    const rawBaseLin = Array.isArray(matExtras?.pbrBaseColorLinear)
      ? (matExtras.pbrBaseColorLinear as number[])
      : undefined;
    return {
      role: rawRole as MaterialRole,
      tintHex: typeof rawTint === "number" ? rawTint : undefined,
      emissiveIntensity: typeof rawEmissive === "number" ? rawEmissive : undefined,
      opacity: typeof rawOpacity === "number" ? rawOpacity : undefined,
      flatShading: rawFlat || undefined,
      ...(isAuthentic
        ? {
            pbrAuthentic: true,
            ...(rawBaseLin && rawBaseLin.length >= 3
              ? {
                  pbrBaseColorLinear: [
                    Number(rawBaseLin[0] ?? 0.7),
                    Number(rawBaseLin[1] ?? 0.7),
                    Number(rawBaseLin[2] ?? 0.7),
                  ] as [number, number, number],
                }
              : {}),
            pbrRoughness:
              typeof matExtras?.pbrRoughness === "number" ? matExtras.pbrRoughness : 0.55,
            pbrMetallic:
              typeof matExtras?.pbrMetallic === "number" ? matExtras.pbrMetallic : 0.04,
            pbrClearcoat:
              typeof matExtras?.pbrClearcoat === "number" ? matExtras.pbrClearcoat : 0,
            pbrClearcoatRoughness:
              typeof matExtras?.pbrClearcoatRoughness === "number"
                ? matExtras.pbrClearcoatRoughness
                : 0.14,
            pbrIor: typeof matExtras?.pbrIor === "number" ? matExtras.pbrIor : 1.5,
            ...(pbrEmissiveLinear ? { pbrEmissiveLinear } : {}),
          }
        : {}),
    };
  }

  // Fallback PBR material role inference for external `sand3d` / Blender `.glb` drops
  const baseFactor = Array.isArray(pbr?.baseColorFactor)
    ? (pbr.baseColorFactor as number[])
    : [0.65, 0.65, 0.68, 1];
  const metallic = typeof pbr?.metallicFactor === "number" ? pbr.metallicFactor : 0;
  const roughness = typeof pbr?.roughnessFactor === "number" ? pbr.roughnessFactor : 0.55;
  const alphaMode = typeof rawMat?.alphaMode === "string" ? rawMat.alphaMode : "OPAQUE";

  const col = new THREE.Color().setRGB(
    baseFactor[0] ?? (hasVertexColors ? 1 : 0.7),
    baseFactor[1] ?? (hasVertexColors ? 1 : 0.7),
    baseFactor[2] ?? (hasVertexColors ? 1 : 0.7),
    THREE.LinearSRGBColorSpace,
  );
  const tintHex = col.getHex();
  const opacity = typeof baseFactor[3] === "number" ? baseFactor[3] : 1;
  const pbrCommon = {
    pbrAuthentic: Boolean(pbr || rawMat || hasVertexColors),
    pbrBaseColorLinear: [
      Number(baseFactor[0] ?? (hasVertexColors ? 1 : 0.7)),
      Number(baseFactor[1] ?? (hasVertexColors ? 1 : 0.7)),
      Number(baseFactor[2] ?? (hasVertexColors ? 1 : 0.7)),
    ] as [number, number, number],
    pbrRoughness: pbr ? roughness : hasVertexColors ? 0.68 : roughness,
    pbrMetallic: pbr ? metallic : 0.02,
    ...(pbrEmissiveLinear ? { pbrEmissiveLinear } : {}),
  };

  if (
    (emissiveFactor[0] ?? 0) + (emissiveFactor[1] ?? 0) + (emissiveFactor[2] ?? 0) >
    0.15
  ) {
    return { role: "emissive", tintHex, emissiveIntensity: 1.5, ...pbrCommon };
  }
  if (alphaMode === "BLEND" || opacity < 0.92) {
    return { role: "glass", tintHex, opacity, ...pbrCommon };
  }
  if (metallic >= 0.45) {
    return { role: "metal", tintHex, ...pbrCommon };
  }
  // Smooth painted/ceramic/CAD fallback (never stamp coarse wood grain onto generic PBR .glb meshes)
  return { role: "paper", tintHex, ...pbrCommon };
}

function parseJointSpec(raw: unknown): ArticulatedJointSpec | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const jointId =
    typeof obj.id === "string" && obj.id
      ? obj.id
      : typeof obj.name === "string" && obj.name
        ? obj.name
        : null;
  if (!jointId) return undefined;
  const rawType = obj.type;
  const type =
    rawType === "prismatic"
      ? "prismatic"
      : rawType === "revolute" || rawType === "continuous"
        ? "revolute"
        : null;
  if (!type) return undefined;
  const rawAxis = Array.isArray(obj.axis) ? obj.axis : [0, 1, 0];
  const ax = Number(rawAxis[0] ?? 0);
  const ay = Number(rawAxis[1] ?? 1);
  const az = Number(rawAxis[2] ?? 0);
  const len = Math.hypot(ax, ay, az) || 1;
  const min =
    typeof obj.min === "number"
      ? obj.min
      : typeof obj.lower === "number"
        ? obj.lower
        : rawType === "continuous"
          ? -6.2832
          : -3.1416;
  const max =
    typeof obj.max === "number"
      ? obj.max
      : typeof obj.upper === "number"
        ? obj.upper
        : rawType === "continuous"
          ? 6.2832
          : 3.1416;
  const initial =
    typeof obj.initial === "number"
      ? obj.initial
      : typeof obj.value === "number"
        ? obj.value
        : 0;
  const mimicObj =
    typeof obj.mimic === "object" && obj.mimic !== null
      ? (obj.mimic as Record<string, unknown>)
      : undefined;
  const mimicJoint =
    typeof obj.mimicJoint === "string" && obj.mimicJoint.length > 0
      ? obj.mimicJoint
      : typeof mimicObj?.joint === "string" && mimicObj.joint.length > 0
        ? mimicObj.joint
        : undefined;
  const mimicRatio =
    typeof obj.mimicRatio === "number" && Number.isFinite(obj.mimicRatio)
      ? obj.mimicRatio
      : typeof mimicObj?.multiplier === "number" && Number.isFinite(mimicObj.multiplier)
        ? mimicObj.multiplier
        : undefined;
  return {
    id: jointId,
    type,
    axis: [ax / len, ay / len, az / len],
    min: Math.min(min, max),
    max: Math.max(min, max),
    initial,
    ...(mimicJoint ? { mimicJoint, mimicRatio: mimicRatio ?? 1 } : {}),
  };
}

/**
 * Deterministically synthesizes seamless dominant-normal Box/Triplanar UV coordinates (`TEXCOORD_0`)
 * for `.glb` / `sand3d` meshes emitted without explicit UV maps so procedural `albedoMap`, `bumpMap`,
 * and `roughnessMap` textures render cleanly across every surface.
 */
function computeTriplanarBoxUvs(
  positions: Float32Array,
  normals: Float32Array | null,
  uvScale = 1.65,
): Float32Array {
  const vertexCount = Math.floor(positions.length / 3);
  const uvs = new Float32Array(vertexCount * 2);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  if (!normals && vertexCount > 0) {
    for (let i = 0; i < vertexCount; i += 1) {
      cx += positions[i * 3]!;
      cy += positions[i * 3 + 1]!;
      cz += positions[i * 3 + 2]!;
    }
    cx /= vertexCount;
    cy /= vertexCount;
    cz /= vertexCount;
  }

  for (let i = 0; i < vertexCount; i += 1) {
    const px = positions[i * 3]!;
    const py = positions[i * 3 + 1]!;
    const pz = positions[i * 3 + 2]!;

    const nx = normals ? Math.abs(normals[i * 3]!) : Math.abs(px - cx);
    const ny = normals ? Math.abs(normals[i * 3 + 1]!) : Math.abs(py - cy);
    const nz = normals ? Math.abs(normals[i * 3 + 2]!) : Math.abs(pz - cz);

    if (nx >= ny && nx >= nz) {
      uvs[i * 2] = pz * uvScale;
      uvs[i * 2 + 1] = py * uvScale;
    } else if (ny >= nz) {
      uvs[i * 2] = px * uvScale;
      uvs[i * 2 + 1] = pz * uvScale;
    } else {
      uvs[i * 2] = px * uvScale;
      uvs[i * 2 + 1] = py * uvScale;
    }
  }
  return uvs;
}

/**
 * 100% synchronous Khronos `glTF 2.0` binary (`.glb`) parser.
 * Zero Promises, zero microtasks — guarantees frame-0 `loadEpisode() -> renderAt(0)` determinism.
 */
export function parseGlbToTemplateSync(glbBytes: Uint8Array, assetId = "custom"): ParsedGlbTemplate {
  if (glbBytes.byteLength < 20) {
    throw new Error(`Invalid GLB '${assetId}': buffer length ${glbBytes.byteLength} < 20.`);
  }
  const dv = new DataView(glbBytes.buffer, glbBytes.byteOffset, glbBytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(
      `Invalid GLB '${assetId}': expected glTF 2.0 header 0x46546c67 v2, got 0x${magic.toString(16)} v${version}.`,
    );
  }

  let cursor = 12;
  let jsonDoc: Record<string, unknown> | null = null;
  let binChunk: Uint8Array = new Uint8Array(0);

  while (cursor + 8 <= glbBytes.byteLength) {
    const chunkLen = dv.getUint32(cursor, true);
    const chunkType = dv.getUint32(cursor + 4, true);
    const chunkStart = cursor + 8;
    const chunkEnd = Math.min(glbBytes.byteLength, chunkStart + chunkLen);
    if (chunkType === 0x4e4f534a) {
      const jsonText = new TextDecoder("utf-8").decode(glbBytes.subarray(chunkStart, chunkEnd));
      jsonDoc = JSON.parse(jsonText) as Record<string, unknown>;
    } else if (chunkType === 0x004e4942) {
      binChunk = glbBytes.subarray(chunkStart, chunkEnd);
    }
    cursor = chunkStart + chunkLen;
  }

  if (!jsonDoc) {
    throw new Error(`Invalid GLB '${assetId}': missing JSON chunk.`);
  }

  const rawNodes = Array.isArray(jsonDoc.nodes) ? (jsonDoc.nodes as Array<Record<string, unknown>>) : [];
  const rawMeshes = Array.isArray(jsonDoc.meshes) ? (jsonDoc.meshes as Array<Record<string, unknown>>) : [];
  const rawMaterials = Array.isArray(jsonDoc.materials)
    ? (jsonDoc.materials as Array<Record<string, unknown>>)
    : [];
  const rawAccessors = Array.isArray(jsonDoc.accessors)
    ? (jsonDoc.accessors as RawGltfAccessor[])
    : [];
  const rawViews = Array.isArray(jsonDoc.bufferViews)
    ? (jsonDoc.bufferViews as RawGltfBufferView[])
    : [];
  const rawScenes = Array.isArray(jsonDoc.scenes)
    ? (jsonDoc.scenes as Array<Record<string, unknown>>)
    : [];
  const sceneIdx = typeof jsonDoc.scene === "number" ? jsonDoc.scene : 0;
  const activeScene = rawScenes[sceneIdx] ?? rawScenes[0];
  const rootIndices = Array.isArray(activeScene?.nodes)
    ? (activeScene.nodes as number[])
    : rawNodes.map((_, idx) => idx);

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const decodedPrimitiveCache = new Map<string, Omit<TemplatePrimitiveData, "material">>();
  const joints = new Map<string, ArticulatedJointSpec>();
  const partsSet = new Set<string>();

  const parsePracticalLight = (raw: unknown): ParsedPracticalLightSpec | undefined => {
    if (!raw || typeof raw !== "object") return undefined;
    const obj = raw as Record<string, unknown>;
    const colorHex = typeof obj.colorHex === "number" ? obj.colorHex : 0xffe4b5;
    const intensity =
      typeof obj.intensity === "number" && Number.isFinite(obj.intensity)
        ? Math.max(0.1, Math.min(3.0, obj.intensity))
        : 1.1;
    const distance =
      typeof obj.distance === "number" && Number.isFinite(obj.distance)
        ? Math.max(0.5, Math.min(16, obj.distance))
        : 3.2;
    return { colorHex, intensity, distance };
  };

  const decodeMeshPrimitives = (
    meshIdx: number,
    nodeExtras: Record<string, unknown> | undefined,
  ): TemplatePrimitiveData[] => {
    const rawMesh = rawMeshes[meshIdx];
    if (!rawMesh || !Array.isArray(rawMesh.primitives)) return [];
    const out: TemplatePrimitiveData[] = [];
    const prims = rawMesh.primitives as Array<Record<string, unknown>>;

    for (let p = 0; p < prims.length; p += 1) {
      const prim = prims[p]!;
      const attrs = (prim.attributes ?? {}) as Record<string, number>;
      if (attrs.POSITION === undefined) continue;

      const cacheId = `m${meshIdx}_p${p}`;
      let geomData = decodedPrimitiveCache.get(cacheId);
      if (!geomData) {
        const posAcc = rawAccessors[attrs.POSITION];
        if (!posAcc) continue;
        const positions = readFloatAccessor(posAcc, rawViews, binChunk);
        const normals =
          attrs.NORMAL !== undefined && rawAccessors[attrs.NORMAL]
            ? readFloatAccessor(rawAccessors[attrs.NORMAL]!, rawViews, binChunk)
            : null;
        const rawUvs =
          attrs.TEXCOORD_0 !== undefined && rawAccessors[attrs.TEXCOORD_0]
            ? readFloatAccessor(rawAccessors[attrs.TEXCOORD_0]!, rawViews, binChunk)
            : null;
        const uvs = rawUvs ?? computeTriplanarBoxUvs(positions, normals);

        let colors: Float32Array | null = null;
        if (attrs.COLOR_0 !== undefined && rawAccessors[attrs.COLOR_0]) {
          const colAcc = rawAccessors[attrs.COLOR_0]!;
          const rawCols = readFloatAccessor(colAcc, rawViews, binChunk);
          if (colAcc.type === "VEC3" && rawCols.length === colAcc.count * 3) {
            colors = rawCols;
          } else if (colAcc.type === "VEC4" && rawCols.length === colAcc.count * 4) {
            colors = new Float32Array(colAcc.count * 3);
            for (let ci = 0; ci < colAcc.count; ci += 1) {
              colors[ci * 3] = rawCols[ci * 4]!;
              colors[ci * 3 + 1] = rawCols[ci * 4 + 1]!;
              colors[ci * 3 + 2] = rawCols[ci * 4 + 2]!;
            }
          }
        }

        const indices =
          typeof prim.indices === "number" && rawAccessors[prim.indices]
            ? readIndexAccessor(rawAccessors[prim.indices]!, rawViews, binChunk)
            : null;

        geomData = { meshCacheId: cacheId, positions, normals, uvs, colors, indices };
        decodedPrimitiveCache.set(cacheId, geomData);
      }

      const matSpec = inferMaterialSpec(
        nodeExtras,
        typeof prim.material === "number" ? rawMaterials[prim.material] : undefined,
        Boolean(geomData.colors),
      );
      out.push({
        ...geomData,
        material: matSpec,
      });
    }
    return out;
  };

  const buildNode = (nodeIdx: number, parentMatrix: THREE.Matrix4): TemplateNodeData => {
    const raw = rawNodes[nodeIdx] ?? {};
    const name = typeof raw.name === "string" ? raw.name : `node_${nodeIdx}`;
    let basePosition: [number, number, number] = [0, 0, 0];
    let baseQuaternion: [number, number, number, number] = [0, 0, 0, 1];
    let baseScale: [number, number, number] = [1, 1, 1];

    if (Array.isArray(raw.matrix) && raw.matrix.length === 16) {
      const m = new THREE.Matrix4().fromArray(raw.matrix as number[]);
      const posV = new THREE.Vector3();
      const quatQ = new THREE.Quaternion();
      const sclV = new THREE.Vector3();
      m.decompose(posV, quatQ, sclV);
      basePosition = [posV.x, posV.y, posV.z];
      baseQuaternion = [quatQ.x, quatQ.y, quatQ.z, quatQ.w];
      baseScale = [sclV.x, sclV.y, sclV.z];
    } else {
      if (Array.isArray(raw.translation) && raw.translation.length >= 3) {
        basePosition = [
          Number(raw.translation[0] ?? 0),
          Number(raw.translation[1] ?? 0),
          Number(raw.translation[2] ?? 0),
        ];
      }
      if (Array.isArray(raw.rotation) && raw.rotation.length >= 4) {
        baseQuaternion = [
          Number(raw.rotation[0] ?? 0),
          Number(raw.rotation[1] ?? 0),
          Number(raw.rotation[2] ?? 0),
          Number(raw.rotation[3] ?? 1),
        ];
      }
      if (Array.isArray(raw.scale) && raw.scale.length >= 3) {
        baseScale = [
          Number(raw.scale[0] ?? 1),
          Number(raw.scale[1] ?? 1),
          Number(raw.scale[2] ?? 1),
        ];
      }
    }

    const localMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...basePosition),
      new THREE.Quaternion(...baseQuaternion),
      new THREE.Vector3(...baseScale),
    );
    const worldMatrix = parentMatrix.clone().multiply(localMatrix);

    const extras =
      typeof raw.extras === "object" && raw.extras !== null
        ? (raw.extras as Record<string, unknown>)
        : undefined;
    const joint = parseJointSpec(extras?.s3d_joint);
    if (joint) {
      joints.set(joint.id, joint);
    }
    const practicalLight = parsePracticalLight(extras?.s3d_light);
    const mech = parsePropMech(extras?.s3d_mech);
    const explicitPartId =
      typeof extras?.s3d_part === "string" && extras.s3d_part.trim().length > 0
        ? extras.s3d_part.trim()
        : undefined;

    const explodeVec: [number, number, number] =
      Array.isArray(extras?.explodeVec) && extras.explodeVec.length >= 3
        ? [
            Number(extras.explodeVec[0] ?? 0),
            Number(extras.explodeVec[1] ?? 0),
            Number(extras.explodeVec[2] ?? 0),
          ]
        : [0, 0, 0];

    const primitives =
      typeof raw.mesh === "number" ? decodeMeshPrimitives(raw.mesh, extras) : [];

    // Accumulate template AABB bounds in asset root space
    const vTmp = new THREE.Vector3();
    for (const prim of primitives) {
      const pos = prim.positions;
      for (let i = 0; i < pos.length; i += 3) {
        vTmp.set(pos[i]!, pos[i + 1]!, pos[i + 2]!).applyMatrix4(worldMatrix);
        if (vTmp.x < minX) minX = vTmp.x;
        if (vTmp.y < minY) minY = vTmp.y;
        if (vTmp.z < minZ) minZ = vTmp.z;
        if (vTmp.x > maxX) maxX = vTmp.x;
        if (vTmp.y > maxY) maxY = vTmp.y;
        if (vTmp.z > maxZ) maxZ = vTmp.z;
      }
    }

    const childIndices = Array.isArray(raw.children) ? (raw.children as number[]) : [];
    const children = childIndices.map((ci) => buildNode(ci, worldMatrix));

    const partId =
      explicitPartId ?? (!practicalLight && (primitives.length > 0 || children.length > 0) ? name : undefined);
    if (partId) {
      partsSet.add(partId);
    }

    return {
      name,
      ...(partId ? { partId } : {}),
      basePosition,
      baseQuaternion,
      baseScale,
      castShadow: extras?.castShadow !== undefined ? Boolean(extras.castShadow) : true,
      receiveShadow: extras?.receiveShadow !== undefined ? Boolean(extras.receiveShadow) : true,
      explodeVec,
      joint,
      ...(practicalLight ? { practicalLight } : {}),
      ...(mech ? { mech } : {}),
      primitives,
      children,
    };
  };

  const identity = new THREE.Matrix4();
  const rootNodes = rootIndices.map((ri) => buildNode(ri, identity));

  const boundsMin: [number, number, number] = [
    Number.isFinite(minX) ? minX : -0.2,
    Number.isFinite(minY) ? minY : 0,
    Number.isFinite(minZ) ? minZ : -0.2,
  ];
  const boundsMax: [number, number, number] = [
    Number.isFinite(maxX) ? maxX : 0.2,
    Number.isFinite(maxY) ? maxY : 0.4,
    Number.isFinite(maxZ) ? maxZ : 0.2,
  ];

  // Auto-populate radial explode vectors for external `.glb` top-level sub-parts lacking explicit `explodeVec`
  const cx = (boundsMin[0] + boundsMax[0]) * 0.5;
  const cy = (boundsMin[1] + boundsMax[1]) * 0.5;
  const cz = (boundsMin[2] + boundsMax[2]) * 0.5;
  const anyExplicitExplode = rootNodes.some(
    (n) =>
      Math.hypot(n.explodeVec[0], n.explodeVec[1], n.explodeVec[2]) > 1e-4 ||
      n.children.some((c) => Math.hypot(c.explodeVec[0], c.explodeVec[1], c.explodeVec[2]) > 1e-4),
  );
  if (!anyExplicitExplode && rootNodes.length > 1) {
    for (let i = 0; i < rootNodes.length; i += 1) {
      const n = rootNodes[i]!;
      const dx = n.basePosition[0] - cx;
      const dy = n.basePosition[1] - cy;
      const dz = n.basePosition[2] - cz;
      if (Math.hypot(dx, dy, dz) > 1e-3) {
        n.explodeVec = [dx * 0.45, dy * 0.45 + 0.06, dz * 0.45];
      } else {
        const angle = (i / rootNodes.length) * Math.PI * 2;
        n.explodeVec = [Math.cos(angle) * 0.16, 0.08 * i, Math.sin(angle) * 0.16];
      }
    }
  }

  let frontYawOffsetDeg = 0;
  if (assetId.startsWith("s3d-") || assetId.startsWith("sand3d-")) {
    let fxSum = 0;
    let fzSum = 0;
    let wSum = 0;
    const frontHints = [
      "door",
      "front",
      "fascia",
      "screen",
      "display",
      "dial",
      "knob",
      "control",
      "panel",
      "drawer",
      "spout",
      "lens",
      "lid",
    ];
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const localMat = new THREE.Matrix4();
    const accumFront = (n: TemplateNodeData, parentWorld: THREE.Matrix4) => {
      tmpPos.set(n.basePosition[0], n.basePosition[1], n.basePosition[2]);
      tmpQuat.set(
        n.baseQuaternion[0],
        n.baseQuaternion[1],
        n.baseQuaternion[2],
        n.baseQuaternion[3],
      );
      tmpScale.set(n.baseScale[0], n.baseScale[1], n.baseScale[2]);
      localMat.compose(tmpPos, tmpQuat, tmpScale);
      const worldMat = parentWorld.clone().multiply(localMat);
      const wx = worldMat.elements[12]!;
      const wz = worldMat.elements[14]!;
      const low = `${n.name} ${n.joint?.id ?? ""}`.toLowerCase();
      const matched = frontHints.some((h) => low.includes(h));
      if (n.joint || matched) {
        const w = matched ? 3.5 : 1.0;
        const dx = wx - cx;
        const dz = wz - cz;
        if (Math.abs(dx) > 0.015 || Math.abs(dz) > 0.015) {
          fxSum += dx * w;
          fzSum += dz * w;
          wSum += w;
        }
      }
      for (const ch of n.children) accumFront(ch, worldMat);
    };
    const identityMat = new THREE.Matrix4();
    for (const rn of rootNodes) accumFront(rn, identityMat);
    if (wSum > 0 && (Math.abs(fxSum) > 0.02 || Math.abs(fzSum) > 0.02)) {
      if (Math.abs(fxSum) >= Math.abs(fzSum) * 1.08) {
        frontYawOffsetDeg = fxSum > 0 ? 90 : -90;
      } else {
        frontYawOffsetDeg = fzSum >= 0 ? 0 : 180;
      }
    } else if (joints.size > 0) {
      frontYawOffsetDeg = 90;
    }
  }

  return {
    assetId,
    boundsMin,
    boundsMax,
    rootNodes,
    joints,
    parts: [...partsSet],
    frontYawOffsetDeg,
  };
}

interface LiveNodeBinding {
  group: THREE.Group;
  meshes: Array<{ mesh: THREE.Mesh; baseMaterial: THREE.Material; baseRole: MaterialRole }>;
  basePosition: THREE.Vector3;
  baseQuaternion: THREE.Quaternion;
  baseScale: THREE.Vector3;
  explodeVec: THREE.Vector3;
  joint?: ArticulatedJointSpec;
  jointAxisVec: THREE.Vector3;
  currentJointValue: number;
  partOverride: PartTransformOverride | null;
}

/**
 * Applies or clears a world-space cutaway `THREE.Plane` on all materials inside an `Object3D`
 * hierarchy (works for both `.glb` catalog props and custom parametric sandbox props).
 */
export function applyObjectCutawayPlane(
  root: THREE.Object3D,
  cutaway: PropCutawayConfig | undefined,
  localCenterY: number,
  planeInstance: THREE.Plane,
  originalSides: Map<THREE.Material, THREE.Side>,
): void {
  if (!cutaway?.enabled) {
    if (originalSides.size === 0) return;
    for (const [mat, origSide] of originalSides) {
      mat.clippingPlanes = null;
      if (mat.side !== origSide) {
        mat.side = origSide;
        mat.needsUpdate = true;
      }
    }
    originalSides.clear();
    return;
  }

  root.updateMatrixWorld(true);
  const localNormal =
    cutaway.axis === "x"
      ? new THREE.Vector3(-1, 0, 0)
      : cutaway.axis === "y"
        ? new THREE.Vector3(0, -1, 0)
        : new THREE.Vector3(0, 0, -1);

  const localPoint = new THREE.Vector3(
    cutaway.axis === "x" ? cutaway.offset : 0,
    localCenterY + (cutaway.axis === "y" ? cutaway.offset : 0),
    cutaway.axis === "z" ? cutaway.offset : 0,
  );

  const worldPoint = localPoint.applyMatrix4(root.matrixWorld);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(root.matrixWorld);
  const worldNormal = localNormal.applyMatrix3(normalMatrix).normalize();
  planeInstance.setFromNormalAndCoplanarPoint(worldNormal, worldPoint);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!originalSides.has(mat)) {
        originalSides.set(mat, mat.side);
      }
      mat.clippingPlanes = [planeInstance];
      if (mat.side !== THREE.DoubleSide) {
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
    }
  });
}

/**
 * Synchronously instantiates a style-reactive, joint-articulated Three.js prop hierarchy
 * from a pre-parsed `.glb` template with zero GPU resource leaks.
 */
export function instantiateArticulatedGlb(options: {
  propId: string;
  template: ParsedGlbTemplate;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  quality?: StyleQualityTier;
  pool: DisposablePool;
}): ArticulatedGlbInstance {
  const { propId, template, stylePack, styleParams, pool } = options;
  const isCinemaStyle = stylePack.manifest.id === "cinema-3d";
  const root = new THREE.Group();
  root.name = `prop-${propId}`;

  const geoCache = new Map<string, THREE.BufferGeometry>();
  const matCache = new Map<string, THREE.Material>();
  const bindings: LiveNodeBinding[] = [];
  const jointBindings = new Map<string, LiveNodeBinding[]>();
  const partBindings = new Map<string, LiveNodeBinding[]>();
  const normalizedPartBindings = new Map<string, LiveNodeBinding[]>();
  const namedGroups = new Map<string, THREE.Group>();
  const mechanisms = new PropMechanismDriver();
  let mountedPracticalLights = 0;

  const normalizePartLookupKey = (key: string): string =>
    key.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

  const getOrCreateGeometry = (prim: TemplatePrimitiveData): THREE.BufferGeometry => {
    const existing = geoCache.get(prim.meshCacheId);
    if (existing) return existing;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(prim.positions, 3));
    if (prim.normals) {
      geo.setAttribute("normal", new THREE.BufferAttribute(prim.normals, 3));
    }
    if (prim.uvs) {
      geo.setAttribute("uv", new THREE.BufferAttribute(prim.uvs, 2));
    }
    if (prim.colors) {
      geo.setAttribute("color", new THREE.BufferAttribute(prim.colors, 3));
    }
    if (prim.indices) {
      geo.setIndex(new THREE.BufferAttribute(prim.indices, 1));
    }
    if (!prim.normals) {
      geo.computeVertexNormals();
    }
    pool.track(geo);
    geoCache.set(prim.meshCacheId, geo);
    return geo;
  };

  const getOrCreateMaterial = (
    spec: ParsedMaterialRoleSpec,
    hasVertexColors: boolean,
  ): THREE.Material => {
    const useAuthenticCinemaPbr = isCinemaStyle && spec.pbrAuthentic === true;
    const key = useAuthenticCinemaPbr
      ? `pbr|${spec.role}|${spec.tintHex ?? "def"}|${spec.pbrRoughness ?? 0.55}|${spec.pbrMetallic ?? 0}|${spec.pbrClearcoat ?? 0}|${spec.pbrIor ?? 1.5}|${spec.opacity ?? 1}|${hasVertexColors ? 1 : 0}`
      : `sty|${spec.role}|${spec.tintHex ?? "def"}|${spec.opacity ?? "def"}|${spec.emissiveIntensity ?? "def"}|${spec.flatShading ? 1 : 0}|${hasVertexColors ? 1 : 0}`;
    const existing = matCache.get(key);
    if (existing) return existing;

    if (useAuthenticCinemaPbr) {
      const wantsSurfaceBump =
        spec.role === "wood" || spec.role === "stone" || spec.role === "fabric";
      const surf = wantsSurfaceBump ? getProceduralSurfaceMaps(spec.role, "realistic") : null;
      const baseColor = spec.pbrBaseColorLinear
        ? new THREE.Color().setRGB(
            spec.pbrBaseColorLinear[0],
            spec.pbrBaseColorLinear[1],
            spec.pbrBaseColorLinear[2],
            THREE.LinearSRGBColorSpace,
          )
        : spec.tintHex !== undefined
          ? new THREE.Color(spec.tintHex)
          : new THREE.Color(0xd4d6dc);
      const opacity = spec.opacity ?? 1;
      const roughness = Math.max(0.04, Math.min(1, spec.pbrRoughness ?? 0.55));
      const metalness = Math.max(0, Math.min(1, spec.pbrMetallic ?? 0.04));
      const clearcoat = Math.max(0, Math.min(1, spec.pbrClearcoat ?? 0));
      const isTransparent = opacity < 0.985 || spec.role === "glass";
      const emissiveColor = spec.pbrEmissiveLinear
        ? new THREE.Color().setRGB(
            spec.pbrEmissiveLinear[0],
            spec.pbrEmissiveLinear[1],
            spec.pbrEmissiveLinear[2],
            THREE.LinearSRGBColorSpace,
          )
        : spec.role === "emissive"
          ? baseColor.clone()
          : undefined;

      const mat =
        clearcoat > 0.02 || isTransparent
          ? new THREE.MeshPhysicalMaterial({
              color: baseColor,
              vertexColors: hasVertexColors,
              roughness,
              metalness,
              clearcoat,
              clearcoatRoughness: spec.pbrClearcoatRoughness ?? 0.14,
              ior: spec.pbrIor ?? 1.5,
              ...(isTransparent
                ? {
                    transparent: true,
                    opacity: Math.max(0.18, opacity),
                    transmission: spec.role === "glass" ? Math.max(0.35, 1 - opacity * 0.72) : 0,
                  }
                : {}),
              ...(surf ? { bumpMap: surf.bumpMap, bumpScale: surf.bumpScale * 0.25 } : {}),
              ...(emissiveColor
                ? {
                    emissive: emissiveColor,
                    emissiveIntensity: spec.emissiveIntensity ?? 1.25,
                  }
                : {}),
              flatShading: Boolean(spec.flatShading),
            })
          : new THREE.MeshStandardMaterial({
              color: baseColor,
              vertexColors: hasVertexColors,
              roughness,
              metalness,
              ...(surf ? { bumpMap: surf.bumpMap, bumpScale: surf.bumpScale * 0.28 } : {}),
              ...(emissiveColor
                ? {
                    emissive: emissiveColor,
                    emissiveIntensity: spec.emissiveIntensity ?? 1.25,
                  }
                : {}),
              flatShading: Boolean(spec.flatShading),
            });
      pool.track(mat);
      matCache.set(key, mat);
      return mat;
    }

    const mat = pool.track(
      stylePack.createMaterial(
        spec.role,
        {
          ...(spec.tintHex !== undefined ? { tintHex: spec.tintHex } : {}),
          ...(spec.opacity !== undefined ? { opacity: spec.opacity } : {}),
          ...(spec.emissiveIntensity !== undefined
            ? { emissiveIntensity: spec.emissiveIntensity }
            : {}),
          ...(spec.flatShading ? { flatShading: true } : {}),
        },
        styleParams,
      ),
    );
    if (hasVertexColors && "vertexColors" in mat) {
      (mat as THREE.MeshStandardMaterial).vertexColors = true;
      mat.needsUpdate = true;
    }
    matCache.set(key, mat);
    return mat;
  };

  const mountNode = (nodeData: TemplateNodeData): THREE.Group => {
    const group = new THREE.Group();
    group.name = nodeData.name;
    namedGroups.set(nodeData.name, group);

    const basePos = new THREE.Vector3(...nodeData.basePosition);
    const baseQuat = new THREE.Quaternion(...nodeData.baseQuaternion);
    const baseScl = new THREE.Vector3(...nodeData.baseScale);
    group.position.copy(basePos);
    group.quaternion.copy(baseQuat);
    group.scale.copy(baseScl);

    if (
      nodeData.practicalLight &&
      isCinemaStyle &&
      mountedPracticalLights < 2
    ) {
      const pl = new THREE.PointLight(
        nodeData.practicalLight.colorHex,
        nodeData.practicalLight.intensity,
        nodeData.practicalLight.distance,
        1.6,
      );
      pl.castShadow = false;
      group.add(pl);
      mountedPracticalLights += 1;
    }

    const mountedMeshes: LiveNodeBinding["meshes"] = [];
    for (const prim of nodeData.primitives) {
      const baseMaterial = getOrCreateMaterial(prim.material, prim.colors !== null);
      const mesh = new THREE.Mesh(getOrCreateGeometry(prim), baseMaterial);
      mesh.castShadow = nodeData.castShadow;
      mesh.receiveShadow = nodeData.receiveShadow;
      group.add(mesh);
      mountedMeshes.push({ mesh, baseMaterial, baseRole: prim.material.role });
    }

    const binding: LiveNodeBinding = {
      group,
      meshes: mountedMeshes,
      basePosition: basePos,
      baseQuaternion: baseQuat,
      baseScale: baseScl,
      explodeVec: new THREE.Vector3(...nodeData.explodeVec),
      joint: nodeData.joint,
      jointAxisVec: nodeData.joint
        ? new THREE.Vector3(...nodeData.joint.axis).normalize()
        : new THREE.Vector3(0, 1, 0),
      currentJointValue: nodeData.joint?.initial ?? 0,
      partOverride: null,
    };
    bindings.push(binding);

    if (nodeData.joint) {
      const list = jointBindings.get(nodeData.joint.id) ?? [];
      list.push(binding);
      jointBindings.set(nodeData.joint.id, list);
    }

    const registerPartKey = (pKey: string): void => {
      if (!pKey) return;
      const list = partBindings.get(pKey) ?? [];
      if (!list.includes(binding)) list.push(binding);
      partBindings.set(pKey, list);

      const norm = normalizePartLookupKey(pKey);
      if (norm) {
        const nList = normalizedPartBindings.get(norm) ?? [];
        if (!nList.includes(binding)) nList.push(binding);
        normalizedPartBindings.set(norm, nList);
      }
    };

    if (nodeData.partId) {
      registerPartKey(nodeData.partId);
    }
    if (nodeData.name && !nodeData.practicalLight) {
      registerPartKey(nodeData.name);
    }

    for (const childData of nodeData.children) {
      group.add(mountNode(childData));
    }
    if (nodeData.mech) mechanisms.add(group, nodeData.mech, (o) => pool.track(o));

    return group;
  };

  for (const rn of template.rootNodes) {
    root.add(mountNode(rn));
  }
  const movableGroups = new Set<THREE.Object3D>(bindings.filter((b) => b.joint || mechanisms.has(b.group)).map((b) => b.group));
  for (const name of ["submerged_medal_body", "oak_canopy_pivot"]) {
    const g = namedGroups.get(name);
    if (g) movableGroups.add(g);
  }

  let currentExplode01 = 0;
  const qDelta = new THREE.Quaternion();
  const qPartDelta = new THREE.Quaternion();
  const eulerPartTmp = new THREE.Euler(0, 0, 0, "XYZ");
  const clipPlane = new THREE.Plane();
  const originalMaterialSides = new Map<THREE.Material, THREE.Side>();

  const syncBindingTransform = (b: LiveNodeBinding): void => {
    b.group.position.copy(b.basePosition);
    b.group.scale.copy(b.baseScale);
    if (currentExplode01 !== 0) {
      b.group.position.addScaledVector(b.explodeVec, currentExplode01);
    }

    if (!b.joint) {
      b.group.quaternion.copy(b.baseQuaternion);
    } else {
      const clamped = Math.max(b.joint.min, Math.min(b.joint.max, b.currentJointValue));
      if (b.joint.type === "prismatic") {
        b.group.position.addScaledVector(b.jointAxisVec, clamped);
        b.group.quaternion.copy(b.baseQuaternion);
      } else {
        qDelta.setFromAxisAngle(b.jointAxisVec, clamped);
        b.group.quaternion.copy(b.baseQuaternion).multiply(qDelta);
      }
    }

    const ov = b.partOverride;
    if (!ov) {
      b.group.visible = true;
      if (lastXrayKey === "off") {
        for (const m of b.meshes) {
          if (m.mesh.material !== m.baseMaterial) {
            m.mesh.material = m.baseMaterial;
          }
        }
      }
      return;
    }

    b.group.visible = ov.visible ?? true;
    if (ov.translate) {
      b.group.position.x += ov.translate[0];
      b.group.position.y += ov.translate[1];
      b.group.position.z += ov.translate[2];
    }
    if (ov.rotateDeg) {
      eulerPartTmp.set(
        (ov.rotateDeg[0] * Math.PI) / 180,
        (ov.rotateDeg[1] * Math.PI) / 180,
        (ov.rotateDeg[2] * Math.PI) / 180,
        "XYZ",
      );
      qPartDelta.setFromEuler(eulerPartTmp);
      b.group.quaternion.multiply(qPartDelta);
    }
    if (ov.scale) {
      b.group.scale.set(
        b.baseScale.x * ov.scale[0],
        b.baseScale.y * ov.scale[1],
        b.baseScale.z * ov.scale[2],
      );
    }
    if (ov.tintHex !== undefined) {
      for (const m of b.meshes) {
        m.mesh.material = getOrCreateMaterial(
          { role: m.baseRole, tintHex: ov.tintHex },
          false,
        );
      }
    } else {
      for (const m of b.meshes) {
        if (m.mesh.material !== m.baseMaterial) {
          m.mesh.material = m.baseMaterial;
        }
      }
    }
  };

  const resetJoints = (): void => {
    for (const b of bindings) {
      if (b.joint) {
        b.currentJointValue = b.joint.initial;
      }
      syncBindingTransform(b);
    }
  };

  const resetParts = (): void => {
    for (const b of bindings) {
      if (b.partOverride !== null) {
        b.partOverride = null;
        syncBindingTransform(b);
      }
    }
  };

  const setPartOverride = (partId: string, override: PartTransformOverride): void => {
    const targets =
      partBindings.get(partId) ?? normalizedPartBindings.get(normalizePartLookupKey(partId));
    if (!targets) return;
    for (const b of targets) {
      b.partOverride = override;
      syncBindingTransform(b);
    }
  };

  const resolveCanonicalJointId = (requestedId: string): string | undefined => {
    if (jointBindings.has(requestedId)) return requestedId;
    const reqLow = requestedId.trim().toLowerCase();
    if (!reqLow || jointBindings.size === 0) return undefined;

    const allKeys = [...jointBindings.keys()];
    const ciHit = allKeys.find((k) => k.toLowerCase() === reqLow);
    if (ciHit) return ciHit;

    // Protect bilateral (_l / _r / left / right) joints from accidentally matching the opposite side
    const reqSide = /(?:^|_)(l|left)(?:_|$)/.test(reqLow)
      ? "l"
      : /(?:^|_)(r|right)(?:_|$)/.test(reqLow)
        ? "r"
        : null;
    const candidateKeys = reqSide
      ? allKeys.filter((k) => {
          const kl = k.toLowerCase();
          return reqSide === "l"
            ? /(?:^|_)(l|left)(?:_|$)/.test(kl)
            : /(?:^|_)(r|right)(?:_|$)/.test(kl);
        })
      : allKeys;
    const poolKeys = candidateKeys.length > 0 ? candidateKeys : allKeys;

    const subHit = poolKeys.find((k) => {
      const kl = k.toLowerCase();
      return kl.includes(reqLow) || reqLow.includes(kl.replace(/_joint$/, ""));
    });
    if (subHit) return subHit;

    // Direct mehan-rig/v1 mechanism role-suffix matching (_hinge, _slide, _press, _spin, _yaw, _pitch, _roll, _steer, _flex)
    const roleMatch = /(?:^|_)(hinge|slide|press|spin|yaw|pitch|roll|steer|flex)$/.exec(reqLow);
    if (roleMatch) {
      const roleSuffix = `_${roleMatch[1]!}`;
      const suffixKey = poolKeys.find((k) => k.toLowerCase().endsWith(roleSuffix));
      if (suffixKey) return suffixKey;
    }

    const isPressIntent = /(press|button|trigger|pedal|key)/.test(reqLow);
    const isFlexIntent = /(flex|tail|antenna|stem|cable|sway)/.test(reqLow);
    const isRollIntent = /(roll|dial|knob|collar)/.test(reqLow);
    const isYawIntent = /(azimuth|pan|yaw|swivel|turntable|beacon|handlebar|steer|globe|waist_turn|head_turn|twist)/.test(
      reqLow,
    );
    const isPitchIntent = /(altitude|tilt|pitch|boom|elbow|arm|tube|nod|swing|neck)/.test(reqLow);
    const isDoorIntent = /(door|lid|flap|cover|hood|gate|oven|cabinet|chest|hinge)/.test(reqLow);
    const isSpinIntent = /(wheel|drum|rotor|blade|fan|sail|spin)/.test(reqLow);
    const isSlideIntent = /(slide|drawer|tray|focus|rack|extend|clamp|push|pull)/.test(reqLow);

    if (isPressIntent) {
      const pressKey = poolKeys.find((k) => /(_press|press|button|trigger|pedal)/i.test(k));
      if (pressKey) return pressKey;
    }
    if (isFlexIntent) {
      const flexKey = poolKeys.find((k) => /(_flex|flex|sway|stem|tail|antenna)/i.test(k));
      if (flexKey) return flexKey;
    }
    if (isRollIntent) {
      const rollKey = poolKeys.find((k) => /(_roll|roll|dial|knob)/i.test(k));
      if (rollKey) return rollKey;
    }
    if (isSlideIntent) {
      const slideKey =
        poolKeys.find((k) => /(_slide|slide|drawer|tray|focus|rack|extend|clamp)/i.test(k)) ??
        poolKeys.find((k) => template.joints.get(k)?.type === "prismatic");
      if (slideKey) return slideKey;
    }
    if (isDoorIntent) {
      const doorKey = poolKeys.find((k) => /(_hinge|door|lid|flap|cover|hood|gate|hinge)/i.test(k));
      if (doorKey) return doorKey;
    }
    if (isSpinIntent) {
      const spinKey = poolKeys.find((k) => /(_spin|wheel|drum|rotor|blade|fan|sail|spin|beacon)/i.test(k));
      if (spinKey) return spinKey;
    }
    if (isYawIntent) {
      const yawKey =
        poolKeys.find((k) => /(_yaw|_steer|azimuth|pan|yaw|swivel|turn|twist|beacon|steer|handlebar)/i.test(k)) ??
        poolKeys.find((k) => {
          const j = template.joints.get(k);
          return j?.type === "revolute" && Math.abs(j.axis[1]) >= 0.7;
        });
      if (yawKey) return yawKey;
    }
    if (isPitchIntent) {
      const pitchKey =
        poolKeys.find((k) => /(_pitch|_bend|altitude|tilt|pitch|elbow|arm|head|boom|nod|tube|swing)/i.test(k)) ??
        poolKeys.find((k) => {
          const j = template.joints.get(k);
          return (
            j?.type === "revolute" &&
            (Math.abs(j.axis[0]) >= 0.7 || Math.abs(j.axis[2]) >= 0.7)
          );
        });
      if (pitchKey) return pitchKey;
    }

    if (allKeys.length === 1 && !reqSide) return allKeys[0];
    return undefined;
  };

  const setJointValue = (jointId: string, value: number): void => {
    const resolvedId = resolveCanonicalJointId(jointId);
    if (!resolvedId) return;
    const targets = jointBindings.get(resolvedId);
    if (!targets) return;
    let clampedLeader = value;
    for (const b of targets) {
      if (!b.joint) continue;
      clampedLeader = Math.max(b.joint.min, Math.min(b.joint.max, value));
      b.currentJointValue = clampedLeader;
      syncBindingTransform(b);
    }
    // Propagate coupled Sand3D mimic joints (scissors, pliers, double-doors, gears)
    for (const b of bindings) {
      if (!b.joint || b.joint.id === resolvedId || b.joint.mimicJoint !== resolvedId) continue;
      const coupled = clampedLeader * (b.joint.mimicRatio ?? 1);
      b.currentJointValue = Math.max(b.joint.min, Math.min(b.joint.max, coupled));
      syncBindingTransform(b);
    }
  };

  const setExplode01 = (explode01: number): void => {
    currentExplode01 = Math.max(0, Math.min(1, explode01));
    for (const b of bindings) {
      syncBindingTransform(b);
    }
  };

  const setCutaway = (cutaway: PropCutawayConfig | undefined, centerHeightY: number): void => {
    applyObjectCutawayPlane(root, cutaway, centerHeightY, clipPlane, originalMaterialSides);
  };

  let xrayShellMat: THREE.ShaderMaterial | null = null;
  let xrayGoldMat: THREE.MeshStandardMaterial | null = null;
  const localizedXrayMatByMesh = new WeakMap<THREE.Mesh, THREE.ShaderMaterial>();
  let xrayBoxGroup: THREE.Group | null = null;
  const sharedRootInvMat = new THREE.Matrix4();
  let lastXrayKey = "off";

  const ensureXrayMaterials = (colorHex: number, opacity: number): void => {
    if (!xrayShellMat) {
      xrayShellMat = pool.track(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: {
            uColor: { value: new THREE.Color(colorHex) },
            uOpacity: { value: opacity },
          },
          vertexShader: /* glsl */ `
            varying vec3 vNormalView;
            varying vec3 vViewDir;
            void main() {
              vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
              vNormalView = normalize(normalMatrix * normal);
              vViewDir = normalize(-mvPos.xyz);
              gl_Position = projectionMatrix * mvPos;
            }
          `,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec3 vNormalView;
            varying vec3 vViewDir;
            void main() {
              float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
              float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.85);
              vec3 col = mix(uColor * 0.45, uColor * 1.55 + vec3(0.28), fresnel);
              float alpha = clamp(uOpacity * 0.42 + fresnel * 0.72, 0.10, 0.86);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        }),
      );
    } else {
      (xrayShellMat.uniforms.uColor!.value as THREE.Color).setHex(colorHex);
      xrayShellMat.uniforms.uOpacity!.value = opacity;
    }
    if (!xrayGoldMat) {
      xrayGoldMat = pool.track(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(0xfcd34d),
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 1.95,
          roughness: 0.22,
          metalness: 0.18,
        }),
      );
    }
  };

  const getOrCreateLocalizedXrayMaterial = (
    mesh: THREE.Mesh,
    baseMat: THREE.Material,
    bounds: PropXrayBoundsConfig,
    colorHex: number,
    opacity: number,
  ): THREE.ShaderMaterial => {
    let mat = localizedXrayMatByMesh.get(mesh);
    const baseColor =
      "color" in baseMat && (baseMat as THREE.MeshStandardMaterial).color
        ? (baseMat as THREE.MeshStandardMaterial).color.clone()
        : new THREE.Color(0x285475);
    if (!mat) {
      mat = pool.track(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: true,
          side: THREE.DoubleSide,
          uniforms: {
            uBaseColor: { value: baseColor },
            uXrayColor: { value: new THREE.Color(colorHex) },
            uXrayOpacity: { value: opacity },
            uBoundsMin: { value: new THREE.Vector3(...bounds.min) },
            uBoundsMax: { value: new THREE.Vector3(...bounds.max) },
            uRootInvMat: { value: sharedRootInvMat },
          },
          vertexShader: /* glsl */ `
            uniform mat4 uRootInvMat;
            varying vec3 vPropLocalPos;
            varying vec3 vWorldNormal;
            varying vec3 vNormalView;
            varying vec3 vViewDir;
            void main() {
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vPropLocalPos = (uRootInvMat * worldPos).xyz;
              vWorldNormal = normalize(mat3(modelMatrix) * normal);
              vec4 mvPos = viewMatrix * worldPos;
              vNormalView = normalize(normalMatrix * normal);
              vViewDir = normalize(-mvPos.xyz);
              gl_Position = projectionMatrix * mvPos;
            }
          `,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform vec3 uBaseColor;
            uniform vec3 uXrayColor;
            uniform float uXrayOpacity;
            uniform vec3 uBoundsMin;
            uniform vec3 uBoundsMax;
            varying vec3 vPropLocalPos;
            varying vec3 vWorldNormal;
            varying vec3 vNormalView;
            varying vec3 vViewDir;
            void main() {
              vec3 dMin = vPropLocalPos - uBoundsMin;
              vec3 dMax = uBoundsMax - vPropLocalPos;
              float insideDist = min(min(min(dMin.x, dMin.y), dMin.z), min(min(dMax.x, dMax.y), dMax.z));
              bool inside = insideDist > 0.0;
              if (inside) {
                // Soft cyan holographic glass shell with glowing cut-seam rim!
                float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
                float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 1.75);
                float seamGlow = smoothstep(0.08, 0.0, insideDist);
                float scan = 0.88 + 0.12 * sin(vPropLocalPos.y * 46.0);
                vec3 col = mix(uXrayColor * 0.42, uXrayColor * 1.65 + vec3(0.32), max(fresnel, seamGlow)) * scan;
                float alpha = clamp(uXrayOpacity * 0.32 + fresnel * 0.56 + seamGlow * 0.58, 0.08, 0.88);
                gl_FragColor = vec4(col, alpha);
              } else {
                // Solid painted metal outside the holographic cutaway box!
                vec3 lightDir = normalize(vec3(0.58, 0.72, 0.38));
                float ndl = max(dot(normalize(vWorldNormal), lightDir), 0.0);
                float shade = 0.36 + ndl * 0.72;
                float rimEdge = smoothstep(-0.045, 0.0, insideDist);
                vec3 solidCol = uBaseColor * shade;
                solidCol = mix(solidCol, uXrayColor * 1.45 + vec3(0.25), rimEdge * 0.82);
                gl_FragColor = vec4(solidCol, 1.0);
              }
            }
          `,
        }),
      );
      localizedXrayMatByMesh.set(mesh, mat);
    } else {
      (mat.uniforms.uBaseColor!.value as THREE.Color).copy(baseColor);
      (mat.uniforms.uXrayColor!.value as THREE.Color).setHex(colorHex);
      mat.uniforms.uXrayOpacity!.value = opacity;
      (mat.uniforms.uBoundsMin!.value as THREE.Vector3).set(...bounds.min);
      (mat.uniforms.uBoundsMax!.value as THREE.Vector3).set(...bounds.max);
    }
    mesh.onBeforeRender = () => {
      sharedRootInvMat.copy(root.matrixWorld).invert();
    };
    return mat;
  };

  const syncXrayBoundsBox = (bounds: PropXrayBoundsConfig | undefined): void => {
    if (!bounds) {
      if (xrayBoxGroup) xrayBoxGroup.visible = false;
      return;
    }
    const glowHex = bounds.boxGlowHex ?? 0x38bdf8;
    const sx = Math.max(0.08, bounds.max[0] - bounds.min[0]);
    const sy = Math.max(0.08, bounds.max[1] - bounds.min[1]);
    const sz = Math.max(0.08, bounds.max[2] - bounds.min[2]);
    const cx = (bounds.min[0] + bounds.max[0]) * 0.5;
    const cy = (bounds.min[1] + bounds.max[1]) * 0.5;
    const cz = (bounds.min[2] + bounds.max[2]) * 0.5;

    if (!xrayBoxGroup) {
      xrayBoxGroup = new THREE.Group();
      xrayBoxGroup.name = "xray_hologram_bounds_box";
      const unitBoxGeo = pool.track(new THREE.BoxGeometry(1, 1, 1));
      const fillMat = pool.track(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(glowHex),
          transparent: true,
          opacity: 0.11,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const fillMesh = new THREE.Mesh(unitBoxGeo, fillMat);
      fillMesh.name = "xray_box_fill";
      fillMesh.renderOrder = 2;

      const edgesGeo = pool.track(new THREE.EdgesGeometry(unitBoxGeo));
      const edgeMat = pool.track(
        new THREE.LineBasicMaterial({
          color: new THREE.Color(glowHex),
          transparent: true,
          opacity: 0.92,
        }),
      );
      const edgeLines = new THREE.LineSegments(edgesGeo, edgeMat);
      edgeLines.name = "xray_box_wireframe";
      edgeLines.renderOrder = 5;

      // Subtle glowing inner glass grid frames for reference-short blueprint feel
      const innerEdges = new THREE.LineSegments(edgesGeo, edgeMat);
      innerEdges.scale.set(0.985, 0.985, 0.985);
      innerEdges.renderOrder = 5;

      xrayBoxGroup.add(fillMesh, edgeLines, innerEdges);
      root.add(xrayBoxGroup);
    }

    xrayBoxGroup.visible = true;
    xrayBoxGroup.position.set(cx, cy, cz);
    xrayBoxGroup.scale.set(sx, sy, sz);
  };

  const setXrayMode = (xray: PropXrayConfig | undefined): void => {
    if (!xray || !xray.enabled) {
      if (lastXrayKey === "off") return;
      lastXrayKey = "off";
      syncXrayBoundsBox(undefined);
      for (const b of bindings) {
        for (const m of b.meshes) {
          m.mesh.material = m.baseMaterial;
          m.mesh.renderOrder = 0;
          m.mesh.onBeforeRender = () => {};
        }
      }
      return;
    }
    const colorHex = xray.colorHex ?? 0x22d3ee;
    const opacity = xray.opacity ?? 0.24;
    const highlights = (xray.highlightParts ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean);
    const bounds = xray.bounds;
    const boundsKey = bounds
      ? `b:${bounds.min.join(",")}:${bounds.max.join(",")}:${bounds.solidOutsideBounds !== false ? 1 : 0}`
      : "full";
    const key = `on:${colorHex}:${opacity.toFixed(2)}:${highlights.join(",")}:${boundsKey}`;
    lastXrayKey = key;
    ensureXrayMaterials(colorHex, opacity);
    syncXrayBoundsBox(bounds);

    if (bounds && bounds.solidOutsideBounds !== false) {
      root.updateMatrixWorld(true);
      sharedRootInvMat.copy(root.matrixWorld).invert();
      const boxBounds = new THREE.Box3(
        new THREE.Vector3(...bounds.min),
        new THREE.Vector3(...bounds.max),
      );
      const meshBox = new THREE.Box3();
      const relMat = new THREE.Matrix4();

      for (const b of bindings) {
        const gName = b.group.name.toLowerCase();
        const isHighlighted = highlights.some((h) => gName === h || gName.includes(h));
        for (const m of b.meshes) {
          if (isHighlighted && xrayGoldMat) {
            if (m.mesh.material !== xrayGoldMat) m.mesh.material = xrayGoldMat;
            m.mesh.renderOrder = 4;
            m.mesh.onBeforeRender = () => {};
            continue;
          }
          m.mesh.geometry.computeBoundingBox();
          const gb = m.mesh.geometry.boundingBox;
          let overlaps = true;
          if (gb) {
            relMat.multiplyMatrices(sharedRootInvMat, m.mesh.matrixWorld);
            meshBox.copy(gb).applyMatrix4(relMat);
            overlaps = meshBox.intersectsBox(boxBounds);
          }
          if (!overlaps) {
            m.mesh.material = m.baseMaterial;
            m.mesh.renderOrder = 0;
            m.mesh.onBeforeRender = () => {};
          } else {
            const locMat = getOrCreateLocalizedXrayMaterial(
              m.mesh,
              m.baseMaterial,
              bounds,
              colorHex,
              opacity,
            );
            m.mesh.material = locMat;
            m.mesh.renderOrder = 2;
          }
        }
      }
      return;
    }

    for (const b of bindings) {
      const gName = b.group.name.toLowerCase();
      const isHighlighted = highlights.some((h) => gName === h || gName.includes(h));
      for (const m of b.meshes) {
        if (isHighlighted && xrayGoldMat) {
          if (m.mesh.material !== xrayGoldMat) m.mesh.material = xrayGoldMat;
          m.mesh.renderOrder = 3;
        } else if (xrayShellMat) {
          if (m.mesh.material !== xrayShellMat) m.mesh.material = xrayShellMat;
          m.mesh.renderOrder = 1;
        }
      }
    }
  };

  const submergedMedalBody = namedGroups.get("submerged_medal_body");
  const oakCanopyPivot = namedGroups.get("oak_canopy_pivot");

  const updateAmbientAt = (timeSec: number, seed: number, travelM = 0): void => {
    if (mechanisms.size > 0) mechanisms.evaluate(timeSec, seed, travelM);
    if (template.assetId === "aqua-regia-jar" && submergedMedalBody) {
      submergedMedalBody.rotation.set(
        -0.36 + Math.cos(timeSec * 1.4) * 0.04,
        0.18 + Math.sin(timeSec * 1.8) * 0.18,
        0.24,
      );
    } else if (template.assetId === "oak-tree" && oakCanopyPivot) {
      const swayBindings = jointBindings.get("canopy_sway");
      const baseJointZ = swayBindings?.[0]?.currentJointValue ?? 0;
      const windZ = deterministicWave(timeSec, seed, 0.42, 7) * 0.06;
      const windX = deterministicWave(timeSec, seed, 0.31, 8) * 0.04;
      oakCanopyPivot.rotation.set(windX, 0, baseJointZ + windZ);
    }
  };

  const getNodeWorldTransform = (
    nodeName: string,
  ): { position: THREE.Vector3; quaternion: THREE.Quaternion } | null => {
    const clean = nodeName.trim();
    if (!clean) return null;
    let target: THREE.Group | undefined = namedGroups.get(clean);
    if (!target) {
      const lower = clean.toLowerCase();
      for (const [k, g] of namedGroups) {
        if (k.toLowerCase() === lower) {
          target = g;
          break;
        }
      }
    }
    if (!target) {
      const norm = normalizePartLookupKey(clean);
      const hit = partBindings.get(clean)?.[0] ?? normalizedPartBindings.get(norm)?.[0];
      target = hit?.group;
    }
    if (!target) return null;
    root.updateMatrixWorld(true);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    target.getWorldPosition(position);
    target.getWorldQuaternion(quaternion);
    return { position, quaternion };
  };

  // Apply initial joint offsets on frame 0
  resetJoints();

  return {
    id: propId,
    assetId: template.assetId,
    root,
    jointIds: [...jointBindings.keys()],
    partIds: template.parts,
    getJointInitialValue(jointId: string): number {
      const resolved = resolveCanonicalJointId(jointId) ?? jointId;
      return template.joints.get(resolved)?.initial ?? 0;
    },
    resetJoints,
    setJointValue,
    resetParts,
    setPartOverride,
    setExplode01,
    setCutaway,
    setXrayMode,
    recolorMatchingParts(resolver: (nodeName: string) => THREE.Color | null): void {
      for (const b of bindings) {
        const targetColor = resolver(b.group.name);
        if (!targetColor) continue;
        for (const m of b.meshes) {
          const cloned = m.baseMaterial.clone();
          if ("color" in cloned && (cloned as THREE.MeshStandardMaterial).color) {
            (cloned as THREE.MeshStandardMaterial).color.copy(targetColor);
          }
          pool.track(cloned);
          m.baseMaterial = cloned;
          m.mesh.material = cloned;
        }
      }
    },
    applyCharacterGouacheToonAndInk(opts?: CharacterGouacheOptions): void {
      // 3-stop luminous warm gouache gradient (eliminates muddy grey-brown PBR neck/chin shadows!)
      const rampData = new Uint8Array([
        172, 168, 174, 255, // clean warm-shadow band (never muddy dark!)
        228, 226, 224, 255, // crisp midtone band
        255, 255, 255, 255, // bright sunlit gouache highlight
      ]);
      const gradTex = pool.track(new THREE.DataTexture(rampData, 3, 1, THREE.RGBAFormat));
      gradTex.minFilter = THREE.NearestFilter;
      gradTex.magFilter = THREE.NearestFilter;
      gradTex.generateMipmaps = false;
      gradTex.needsUpdate = true;

      const inkColor = new THREE.Color(opts?.inkColorHex ?? 0x161b26);
      const thickness = opts?.outlineThicknessM ?? 0.0085;
      const excludeRx = opts?.excludeNodeRegex;

      const hullMat = pool.track(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: true,
          uniforms: {
            uInkColor: { value: inkColor },
            uThickness: { value: thickness },
          },
          vertexShader: /* glsl */ `
            uniform float uThickness;
            void main() {
              vec3 extruded = position + normalize(normal) * uThickness;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            precision highp float;
            uniform vec3 uInkColor;
            void main() {
              gl_FragColor = vec4(uInkColor, 1.0);
            }
          `,
        }),
      );

      // One toon material per colour: parts of the same colour share it (and can be batched).
      const toonByKey = new Map<string, THREE.MeshToonMaterial>();
      for (const b of bindings) {
        if (excludeRx && excludeRx.test(b.group.name)) continue;
        for (const m of b.meshes) {
          const prevColor =
            "color" in m.baseMaterial && (m.baseMaterial as THREE.MeshStandardMaterial).color
              ? (m.baseMaterial as THREE.MeshStandardMaterial).color.clone()
              : new THREE.Color(0xf4cfa8);
          const hasVColor = Boolean(m.mesh.geometry.getAttribute("color"));
          const toonKey = `${prevColor.getHexString()}|${hasVColor ? 1 : 0}`;
          let toonMat = toonByKey.get(toonKey);
          if (!toonMat) {
            toonMat = pool.track(
              new THREE.MeshToonMaterial({
                color: prevColor,
                gradientMap: gradTex,
                vertexColors: hasVColor,
                // Subtle warm self-lift so characters stay luminous & clean even inside shaded train cabs!
                emissive: prevColor.clone().multiplyScalar(0.14),
              }),
            );
            toonByKey.set(toonKey, toonMat);
          }
          m.baseMaterial = toonMat;
          m.mesh.material = toonMat;
          m.mesh.receiveShadow = false; // Prevents jagged self-shadow acne on smooth comic skin/hair!

          // Attach crisp inverted-hull backface ink contour shell (true 2.5D reference-short silhouette!)
          if (!m.mesh.userData.__inkHullAttached) {
            const inkShell = new THREE.Mesh(m.mesh.geometry, hullMat);
            inkShell.name = `${m.mesh.name}_ink_hull`;
            inkShell.castShadow = false;
            inkShell.receiveShadow = false;
            inkShell.frustumCulled = m.mesh.frustumCulled;
            m.mesh.add(inkShell);
            m.mesh.userData.__inkHullAttached = true;
          }
        }
      }
    },
    getNodeWorldTransform,
    updateAmbientAt,
    hasMechanisms: mechanisms.size > 0,
    isMovableNode: (node: THREE.Object3D) => movableGroups.has(node),
  };
}
