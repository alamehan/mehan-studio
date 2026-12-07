import type { MaterialRole } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";
import { GENERATED_CATALOG_GLB_BASE64 } from "./generatedGlbBundle.js";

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

export interface ParsedMaterialRoleSpec {
  role: MaterialRole;
  tintHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
}

export interface TemplatePrimitiveData {
  meshCacheId: string;
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  indices: Uint16Array | Uint32Array | null;
  material: ParsedMaterialRoleSpec;
}

export interface TemplateNodeData {
  name: string;
  basePosition: [number, number, number];
  baseQuaternion: [number, number, number, number];
  baseScale: [number, number, number];
  castShadow: boolean;
  receiveShadow: boolean;
  explodeVec: [number, number, number];
  joint?: ArticulatedJointSpec;
  primitives: TemplatePrimitiveData[];
  children: TemplateNodeData[];
}

export interface ParsedGlbTemplate {
  assetId: string;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  rootNodes: TemplateNodeData[];
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
}

export interface PropCutawayConfig {
  enabled: boolean;
  axis: "x" | "y" | "z";
  offset: number;
}

export interface ArticulatedGlbInstance {
  id: string;
  assetId: string;
  root: THREE.Group;
  jointIds: readonly string[];
  getJointInitialValue(jointId: string): number;
  resetJoints(): void;
  setJointValue(jointId: string, value: number): void;
  setExplode01(explode01: number): void;
  setCutaway(cutaway: PropCutawayConfig | undefined, centerHeightY: number): void;
  updateAmbientAt(timeSec: number, seed: number): void;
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
 * Registers or overrides a catalog/custom `.glb` asset binary at runtime (e.g. external `sand3d` `.glb` drops).
 */
export function registerExternalGlbBytes(assetId: string, glbBytes: Uint8Array): ParsedGlbTemplate {
  const copy = new Uint8Array(glbBytes.byteLength);
  copy.set(glbBytes);
  externalGlbBytesRegistry.set(assetId, copy);
  const parsed = parseGlbToTemplateSync(copy, assetId);
  parsedTemplateCache.set(assetId, parsed);
  return parsed;
}

export function hasRegisteredGlbAsset(assetId: string): boolean {
  return (
    externalGlbBytesRegistry.has(assetId) ||
    Object.prototype.hasOwnProperty.call(GENERATED_CATALOG_GLB_BASE64, assetId)
  );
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

export function getOrParseCatalogGlbTemplate(assetId: string): ParsedGlbTemplate | undefined {
  const cached = parsedTemplateCache.get(assetId);
  if (cached) return cached;

  const extBytes = externalGlbBytesRegistry.get(assetId);
  if (extBytes) {
    const tpl = parseGlbToTemplateSync(extBytes, assetId);
    parsedTemplateCache.set(assetId, tpl);
    return tpl;
  }

  const b64 = GENERATED_CATALOG_GLB_BASE64[assetId];
  if (!b64) return undefined;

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
  const tightStride = numComps * 4;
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

  if (rawRole && VALID_ROLES.has(rawRole as MaterialRole)) {
    return {
      role: rawRole as MaterialRole,
      tintHex: typeof rawTint === "number" ? rawTint : undefined,
      emissiveIntensity: typeof rawEmissive === "number" ? rawEmissive : undefined,
      opacity: typeof rawOpacity === "number" ? rawOpacity : undefined,
      flatShading: rawFlat || undefined,
    };
  }

  // Fallback PBR material role inference for external `sand3d` / Blender `.glb` drops
  const pbr =
    rawMat && typeof rawMat.pbrMetallicRoughness === "object" && rawMat.pbrMetallicRoughness !== null
      ? (rawMat.pbrMetallicRoughness as Record<string, unknown>)
      : undefined;
  const baseFactor = Array.isArray(pbr?.baseColorFactor)
    ? (pbr.baseColorFactor as number[])
    : [0.65, 0.65, 0.68, 1];
  const metallic = typeof pbr?.metallicFactor === "number" ? pbr.metallicFactor : 0;
  const alphaMode = typeof rawMat?.alphaMode === "string" ? rawMat.alphaMode : "OPAQUE";
  const emissiveFactor = Array.isArray(rawMat?.emissiveFactor)
    ? (rawMat.emissiveFactor as number[])
    : [0, 0, 0];

  const col = new THREE.Color(baseFactor[0] ?? 0.7, baseFactor[1] ?? 0.7, baseFactor[2] ?? 0.7);
  const tintHex = col.getHex();
  const opacity = typeof baseFactor[3] === "number" ? baseFactor[3] : 1;

  if (
    (emissiveFactor[0] ?? 0) + (emissiveFactor[1] ?? 0) + (emissiveFactor[2] ?? 0) >
    0.15
  ) {
    return { role: "emissive", tintHex, emissiveIntensity: 1.5 };
  }
  if (alphaMode === "BLEND" || opacity < 0.92) {
    return { role: "glass", tintHex, opacity };
  }
  if (metallic >= 0.45) {
    return { role: "metal", tintHex };
  }
  return { role: "wood", tintHex };
}

function parseJointSpec(raw: unknown): ArticulatedJointSpec | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id) return undefined;
  const type = obj.type === "prismatic" ? "prismatic" : obj.type === "revolute" ? "revolute" : null;
  if (!type) return undefined;
  const rawAxis = Array.isArray(obj.axis) ? obj.axis : [0, 1, 0];
  const ax = Number(rawAxis[0] ?? 0);
  const ay = Number(rawAxis[1] ?? 1);
  const az = Number(rawAxis[2] ?? 0);
  const len = Math.hypot(ax, ay, az) || 1;
  const min = typeof obj.min === "number" ? obj.min : -3.1416;
  const max = typeof obj.max === "number" ? obj.max : 3.1416;
  const initial = typeof obj.initial === "number" ? obj.initial : 0;
  const mimicJoint =
    typeof obj.mimicJoint === "string" && obj.mimicJoint.length > 0 ? obj.mimicJoint : undefined;
  const mimicRatio =
    typeof obj.mimicRatio === "number" && Number.isFinite(obj.mimicRatio) ? obj.mimicRatio : undefined;
  return {
    id: obj.id,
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
        const indices =
          typeof prim.indices === "number" && rawAccessors[prim.indices]
            ? readIndexAccessor(rawAccessors[prim.indices]!, rawViews, binChunk)
            : null;

        geomData = { meshCacheId: cacheId, positions, normals, uvs, indices };
        decodedPrimitiveCache.set(cacheId, geomData);
      }

      const matSpec = inferMaterialSpec(
        nodeExtras,
        typeof prim.material === "number" ? rawMaterials[prim.material] : undefined,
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

    return {
      name,
      basePosition,
      baseQuaternion,
      baseScale,
      castShadow: extras?.castShadow !== undefined ? Boolean(extras.castShadow) : true,
      receiveShadow: extras?.receiveShadow !== undefined ? Boolean(extras.receiveShadow) : true,
      explodeVec,
      joint,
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

  return {
    assetId,
    boundsMin,
    boundsMax,
    rootNodes,
    joints,
  };
}

interface LiveNodeBinding {
  group: THREE.Group;
  basePosition: THREE.Vector3;
  baseQuaternion: THREE.Quaternion;
  explodeVec: THREE.Vector3;
  joint?: ArticulatedJointSpec;
  jointAxisVec: THREE.Vector3;
  currentJointValue: number;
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
  pool: DisposablePool;
}): ArticulatedGlbInstance {
  const { propId, template, stylePack, styleParams, pool } = options;
  const root = new THREE.Group();
  root.name = `prop-${propId}`;

  const geoCache = new Map<string, THREE.BufferGeometry>();
  const matCache = new Map<string, THREE.Material>();
  const bindings: LiveNodeBinding[] = [];
  const jointBindings = new Map<string, LiveNodeBinding[]>();
  const namedGroups = new Map<string, THREE.Group>();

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

  const getOrCreateMaterial = (spec: ParsedMaterialRoleSpec): THREE.Material => {
    const key = `${spec.role}|${spec.tintHex ?? "def"}|${spec.opacity ?? "def"}|${spec.emissiveIntensity ?? "def"}|${spec.flatShading ? 1 : 0}`;
    const existing = matCache.get(key);
    if (existing) return existing;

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
    matCache.set(key, mat);
    return mat;
  };

  const mountNode = (nodeData: TemplateNodeData): THREE.Group => {
    const group = new THREE.Group();
    group.name = nodeData.name;
    namedGroups.set(nodeData.name, group);

    const basePos = new THREE.Vector3(...nodeData.basePosition);
    const baseQuat = new THREE.Quaternion(...nodeData.baseQuaternion);
    group.position.copy(basePos);
    group.quaternion.copy(baseQuat);
    group.scale.set(...nodeData.baseScale);

    for (const prim of nodeData.primitives) {
      const mesh = new THREE.Mesh(getOrCreateGeometry(prim), getOrCreateMaterial(prim.material));
      mesh.castShadow = nodeData.castShadow;
      mesh.receiveShadow = nodeData.receiveShadow;
      group.add(mesh);
    }

    const binding: LiveNodeBinding = {
      group,
      basePosition: basePos,
      baseQuaternion: baseQuat,
      explodeVec: new THREE.Vector3(...nodeData.explodeVec),
      joint: nodeData.joint,
      jointAxisVec: nodeData.joint
        ? new THREE.Vector3(...nodeData.joint.axis).normalize()
        : new THREE.Vector3(0, 1, 0),
      currentJointValue: nodeData.joint?.initial ?? 0,
    };
    bindings.push(binding);

    if (nodeData.joint) {
      const list = jointBindings.get(nodeData.joint.id) ?? [];
      list.push(binding);
      jointBindings.set(nodeData.joint.id, list);
    }

    for (const childData of nodeData.children) {
      group.add(mountNode(childData));
    }

    return group;
  };

  for (const rn of template.rootNodes) {
    root.add(mountNode(rn));
  }

  let currentExplode01 = 0;
  const qDelta = new THREE.Quaternion();
  const clipPlane = new THREE.Plane();
  const originalMaterialSides = new Map<THREE.Material, THREE.Side>();

  const syncBindingTransform = (b: LiveNodeBinding): void => {
    b.group.position.copy(b.basePosition);
    if (currentExplode01 !== 0) {
      b.group.position.addScaledVector(b.explodeVec, currentExplode01);
    }

    if (!b.joint) {
      b.group.quaternion.copy(b.baseQuaternion);
      return;
    }

    const clamped = Math.max(b.joint.min, Math.min(b.joint.max, b.currentJointValue));
    if (b.joint.type === "prismatic") {
      b.group.position.addScaledVector(b.jointAxisVec, clamped);
      b.group.quaternion.copy(b.baseQuaternion);
    } else {
      qDelta.setFromAxisAngle(b.jointAxisVec, clamped);
      b.group.quaternion.copy(b.baseQuaternion).multiply(qDelta);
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

  const setJointValue = (jointId: string, value: number): void => {
    const targets = jointBindings.get(jointId);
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
      if (!b.joint || b.joint.id === jointId || b.joint.mimicJoint !== jointId) continue;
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

  const submergedMedalBody = namedGroups.get("submerged_medal_body");
  const oakCanopyPivot = namedGroups.get("oak_canopy_pivot");

  const updateAmbientAt = (timeSec: number, seed: number): void => {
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

  // Apply initial joint offsets on frame 0
  resetJoints();

  return {
    id: propId,
    assetId: template.assetId,
    root,
    jointIds: [...jointBindings.keys()],
    getJointInitialValue(jointId: string): number {
      return template.joints.get(jointId)?.initial ?? 0;
    },
    resetJoints,
    setJointValue,
    setExplode01,
    setCutaway,
    updateAmbientAt,
  };
}
