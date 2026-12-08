import type { MaterialRole } from "@mehan-studio/schema";
import * as THREE from "three";

export interface ArticulatedJointMeta {
  id: string;
  type: "revolute" | "prismatic";
  axis: [number, number, number];
  min: number;
  max: number;
  initial?: number;
}

export interface FoundryMaterialSpec {
  role: MaterialRole;
  tintHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
}

export interface FoundryNodeSpec {
  name: string;
  translation?: [number, number, number];
  rotationEuler?: [number, number, number];
  scale?: [number, number, number];
  geometry?: THREE.BufferGeometry;
  material?: FoundryMaterialSpec;
  castShadow?: boolean;
  receiveShadow?: boolean;
  explodeVec?: [number, number, number];
  joint?: ArticulatedJointMeta;
  children?: FoundryNodeSpec[];
}

export interface FoundryAssetSpec {
  assetId: string;
  copyright?: string;
  rootNodes: FoundryNodeSpec[];
}

interface WeldedPrimitive {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
  vertexCount: number;
  minPos: [number, number, number];
  maxPos: [number, number, number];
}

function weldAndIndexGeometry(sourceGeo: THREE.BufferGeometry): WeldedPrimitive {
  const geo = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  if (!geo.getAttribute("normal")) {
    geo.computeVertexNormals();
  }

  const posAttr = geo.getAttribute("position");
  const normAttr = geo.getAttribute("normal");
  if (!posAttr || !normAttr) {
    geo.dispose();
    throw new Error("Foundry geometry is missing position or normal attributes.");
  }

  const triVertexCount = posAttr.count;
  const uniqueMap = new Map<string, number>();
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const rawIndices: number[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < triVertexCount; i += 1) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    let nx = normAttr.getX(i);
    let ny = normAttr.getY(i);
    let nz = normAttr.getZ(i);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    const key = `${Math.round(px * 10000)},${Math.round(py * 10000)},${Math.round(pz * 10000)}|${Math.round(nx * 80)},${Math.round(ny * 80)},${Math.round(nz * 80)}`;
    let idx = uniqueMap.get(key);
    if (idx === undefined) {
      idx = outPos.length / 3;
      uniqueMap.set(key, idx);
      outPos.push(px, py, pz);
      outNorm.push(nx, ny, nz);

      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (pz < minZ) minZ = pz;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
      if (pz > maxZ) maxZ = pz;
    }
    rawIndices.push(idx);
  }

  geo.dispose();

  const vertexCount = outPos.length / 3;
  const indices =
    vertexCount <= 65535 ? new Uint16Array(rawIndices) : new Uint32Array(rawIndices);

  return {
    positions: new Float32Array(outPos),
    normals: new Float32Array(outNorm),
    indices,
    vertexCount,
    minPos: [
      Number.isFinite(minX) ? minX : 0,
      Number.isFinite(minY) ? minY : 0,
      Number.isFinite(minZ) ? minZ : 0,
    ],
    maxPos: [
      Number.isFinite(maxX) ? maxX : 0,
      Number.isFinite(maxY) ? maxY : 0,
      Number.isFinite(maxZ) ? maxZ : 0,
    ],
  };
}

function hexToLinearRgba(hex: number, opacity = 1): [number, number, number, number] {
  const c = new THREE.Color(hex);
  return [
    Number(c.r.toFixed(4)),
    Number(c.g.toFixed(4)),
    Number(c.b.toFixed(4)),
    Number(opacity.toFixed(4)),
  ];
}

function defaultTintForRole(role: MaterialRole): number {
  switch (role) {
    case "wood":
      return 0x7c4d2b;
    case "metal":
      return 0x64748b;
    case "glass":
      return 0xdbeafe;
    case "liquid":
      return 0xea580c;
    case "stone":
      return 0x94a3b8;
    case "fabric":
      return 0x334155;
    case "paper":
      return 0xfef3c7;
    case "emissive":
      return 0xfbbf24;
    case "skin":
    default:
      return 0xe2b89b;
  }
}

function pbrFactorsForRole(role: MaterialRole): { metallic: number; roughness: number; defaultOpacity: number } {
  switch (role) {
    case "metal":
      return { metallic: 0.78, roughness: 0.28, defaultOpacity: 1 };
    case "glass":
      return { metallic: 0.05, roughness: 0.12, defaultOpacity: 0.34 };
    case "liquid":
      return { metallic: 0.04, roughness: 0.18, defaultOpacity: 0.88 };
    case "wood":
      return { metallic: 0.02, roughness: 0.68, defaultOpacity: 1 };
    case "stone":
      return { metallic: 0.02, roughness: 0.84, defaultOpacity: 1 };
    case "paper":
      return { metallic: 0.0, roughness: 0.9, defaultOpacity: 1 };
    case "fabric":
      return { metallic: 0.0, roughness: 0.86, defaultOpacity: 1 };
    case "emissive":
      return { metallic: 0.0, roughness: 0.35, defaultOpacity: 1 };
    case "skin":
    default:
      return { metallic: 0.0, roughness: 0.62, defaultOpacity: 1 };
  }
}

function measureSubtreeMinY(
  nodes: readonly FoundryNodeSpec[],
  parentMatrix = new THREE.Matrix4(),
): number {
  let minY = Number.POSITIVE_INFINITY;
  const v = new THREE.Vector3();
  for (const node of nodes) {
    const localMat = new THREE.Matrix4();
    const pos = new THREE.Vector3(...(node.translation ?? [0, 0, 0]));
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(...(node.rotationEuler ?? [0, 0, 0]), "XYZ"),
    );
    const scl = new THREE.Vector3(...(node.scale ?? [1, 1, 1]));
    localMat.compose(pos, quat, scl);
    const worldMat = parentMatrix.clone().multiply(localMat);

    if (node.geometry) {
      const posAttr = node.geometry.getAttribute("position");
      if (posAttr) {
        for (let i = 0; i < posAttr.count; i += 1) {
          v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(worldMat);
          if (v.y < minY) minY = v.y;
        }
      }
    }
    if (node.children && node.children.length > 0) {
      const childMin = measureSubtreeMinY(node.children, worldMat);
      if (childMin < minY) minY = childMin;
    }
  }
  return minY;
}

function snapRootNodesToGround(rootNodes: readonly FoundryNodeSpec[]): FoundryNodeSpec[] {
  const minY = measureSubtreeMinY(rootNodes);
  if (!Number.isFinite(minY) || Math.abs(minY) <= 0.001) {
    return [...rootNodes];
  }
  const liftY = -minY;
  return rootNodes.map((n) => ({
    ...n,
    translation: [
      n.translation?.[0] ?? 0,
      (n.translation?.[1] ?? 0) + liftY,
      n.translation?.[2] ?? 0,
    ],
  }));
}

/**
 * Encodes a hierarchical cleanroom multi-part 3D asset into a Khronos-compliant
 * `glTF 2.0` Binary (`.glb`, magic `0x46546C67`) container with semantic `materialRole`,
 * `explodeVec`, and `s3d_joint` articulation metadata.
 */
export function encodeFoundryAssetToGlb(rawAsset: FoundryAssetSpec): Uint8Array {
  const asset: FoundryAssetSpec = {
    ...rawAsset,
    rootNodes: snapRootNodesToGround(rawAsset.rootNodes),
  };
  const gltfNodes: Array<Record<string, unknown>> = [];
  const gltfMeshes: Array<Record<string, unknown>> = [];
  const gltfMaterials: Array<Record<string, unknown>> = [];
  const gltfAccessors: Array<Record<string, unknown>> = [];
  const gltfBufferViews: Array<Record<string, unknown>> = [];

  const materialKeyToIndex = new Map<string, number>();
  const meshKeyToIndex = new Map<string, number>();
  const binChunks: Uint8Array[] = [];
  let binByteOffset = 0;

  const appendBinChunk = (bytes: Uint8Array, target?: number): number => {
    const padBefore = (4 - (binByteOffset % 4)) % 4;
    if (padBefore > 0) {
      binChunks.push(new Uint8Array(padBefore));
      binByteOffset += padBefore;
    }
    const viewIndex = gltfBufferViews.length;
    const viewObj: Record<string, unknown> = {
      buffer: 0,
      byteOffset: binByteOffset,
      byteLength: bytes.byteLength,
    };
    if (target !== undefined) {
      viewObj.target = target;
    }
    gltfBufferViews.push(viewObj);
    binChunks.push(bytes);
    binByteOffset += bytes.byteLength;
    return viewIndex;
  };

  const getOrCreateMaterial = (spec: FoundryMaterialSpec): number => {
    const pbr = pbrFactorsForRole(spec.role);
    const tint = spec.tintHex ?? defaultTintForRole(spec.role);
    const opacity = spec.opacity ?? pbr.defaultOpacity;
    const key = `${spec.role}|${tint}|${opacity}|${spec.emissiveIntensity ?? 0}|${spec.flatShading ? 1 : 0}`;
    const existing = materialKeyToIndex.get(key);
    if (existing !== undefined) return existing;

    const rgba = hexToLinearRgba(tint, opacity);
    const matObj: Record<string, unknown> = {
      name: `${spec.role}-${tint.toString(16)}`,
      pbrMetallicRoughness: {
        baseColorFactor: rgba,
        metallicFactor: pbr.metallic,
        roughnessFactor: pbr.roughness,
      },
      doubleSided: spec.role === "glass" || spec.role === "liquid",
      extras: {
        materialRole: spec.role,
        tintHex: tint,
        ...(spec.emissiveIntensity !== undefined ? { emissiveIntensity: spec.emissiveIntensity } : {}),
        ...(spec.opacity !== undefined ? { opacity: spec.opacity } : {}),
        ...(spec.flatShading ? { flatShading: true } : {}),
      },
    };
    if (opacity < 0.995) {
      matObj.alphaMode = "BLEND";
    }
    if (spec.role === "emissive") {
      matObj.emissiveFactor = [rgba[0], rgba[1], rgba[2]];
    }

    const idx = gltfMaterials.length;
    gltfMaterials.push(matObj);
    materialKeyToIndex.set(key, idx);
    return idx;
  };

  const emitNode = (spec: FoundryNodeSpec): number => {
    const nodeIdx = gltfNodes.length;
    const nodeObj: Record<string, unknown> = {
      name: spec.name,
    };
    gltfNodes.push(nodeObj);

    if (spec.translation && (spec.translation[0] !== 0 || spec.translation[1] !== 0 || spec.translation[2] !== 0)) {
      nodeObj.translation = spec.translation.map((v) => Number(v.toFixed(5)));
    }
    if (spec.rotationEuler && (spec.rotationEuler[0] !== 0 || spec.rotationEuler[1] !== 0 || spec.rotationEuler[2] !== 0)) {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(spec.rotationEuler[0], spec.rotationEuler[1], spec.rotationEuler[2], "XYZ"),
      );
      nodeObj.rotation = [
        Number(q.x.toFixed(6)),
        Number(q.y.toFixed(6)),
        Number(q.z.toFixed(6)),
        Number(q.w.toFixed(6)),
      ];
    }
    if (spec.scale && (spec.scale[0] !== 1 || spec.scale[1] !== 1 || spec.scale[2] !== 1)) {
      nodeObj.scale = spec.scale.map((v) => Number(v.toFixed(5)));
    }

    const extras: Record<string, unknown> = {};
    if (spec.material) {
      extras.materialRole = spec.material.role;
      if (spec.material.tintHex !== undefined) extras.tintHex = spec.material.tintHex;
      if (spec.material.emissiveIntensity !== undefined) extras.emissiveIntensity = spec.material.emissiveIntensity;
      if (spec.material.opacity !== undefined) extras.opacity = spec.material.opacity;
      if (spec.material.flatShading) extras.flatShading = true;
    }
    if (spec.castShadow !== undefined) extras.castShadow = spec.castShadow;
    if (spec.receiveShadow !== undefined) extras.receiveShadow = spec.receiveShadow;
    if (spec.explodeVec) {
      extras.explodeVec = spec.explodeVec.map((v) => Number(v.toFixed(4)));
    }
    if (spec.joint) {
      extras.s3d_joint = spec.joint;
    }
    if (Object.keys(extras).length > 0) {
      nodeObj.extras = extras;
    }

    if (spec.geometry) {
      const matIndex = getOrCreateMaterial(spec.material ?? { role: "wood" });
      const meshCacheKey = `${spec.geometry.uuid}|${matIndex}`;
      let meshIndex = meshKeyToIndex.get(meshCacheKey);

      if (meshIndex === undefined) {
        const welded = weldAndIndexGeometry(spec.geometry);
        const posBytes = new Uint8Array(
          welded.positions.buffer,
          welded.positions.byteOffset,
          welded.positions.byteLength,
        );
        const normBytes = new Uint8Array(
          welded.normals.buffer,
          welded.normals.byteOffset,
          welded.normals.byteLength,
        );
        const idxBytes = new Uint8Array(
          welded.indices.buffer,
          welded.indices.byteOffset,
          welded.indices.byteLength,
        );

        const posView = appendBinChunk(posBytes, 34962); // ARRAY_BUFFER
        const normView = appendBinChunk(normBytes, 34962);
        const idxView = appendBinChunk(idxBytes, 34963); // ELEMENT_ARRAY_BUFFER

        const posAccessor = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: posView,
          componentType: 5126, // FLOAT
          count: welded.vertexCount,
          type: "VEC3",
          min: welded.minPos,
          max: welded.maxPos,
        });

        const normAccessor = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: normView,
          componentType: 5126, // FLOAT
          count: welded.vertexCount,
          type: "VEC3",
        });

        const idxAccessor = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: idxView,
          componentType: welded.indices instanceof Uint16Array ? 5123 : 5125,
          count: welded.indices.length,
          type: "SCALAR",
        });

        meshIndex = gltfMeshes.length;
        gltfMeshes.push({
          name: `${spec.name}_mesh`,
          primitives: [
            {
              attributes: {
                POSITION: posAccessor,
                NORMAL: normAccessor,
              },
              indices: idxAccessor,
              material: matIndex,
              mode: 4, // TRIANGLES
            },
          ],
        });
        meshKeyToIndex.set(meshCacheKey, meshIndex);
      }

      nodeObj.mesh = meshIndex;
    }

    if (spec.children && spec.children.length > 0) {
      nodeObj.children = spec.children.map((child) => emitNode(child));
    }

    return nodeIdx;
  };

  const rootNodeIndices = asset.rootNodes.map((n) => emitNode(n));

  const binPad = (4 - (binByteOffset % 4)) % 4;
  if (binPad > 0) {
    binChunks.push(new Uint8Array(binPad));
    binByteOffset += binPad;
  }

  const gltfDoc: Record<string, unknown> = {
    asset: {
      version: "2.0",
      generator: "Mehan Studio Cleanroom GLB Foundry v1",
      copyright: asset.copyright ?? "PROCEDURAL-CLEANROOM (@alamehan)",
    },
    scene: 0,
    scenes: [
      {
        name: asset.assetId,
        nodes: rootNodeIndices,
      },
    ],
    nodes: gltfNodes,
    meshes: gltfMeshes,
    materials: gltfMaterials,
    accessors: gltfAccessors,
    bufferViews: gltfBufferViews,
    buffers: [{ byteLength: binByteOffset }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltfDoc), "utf8");
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonLength = jsonRaw.byteLength + jsonPad;

  const totalLength = 12 + 8 + jsonLength + 8 + binByteOffset;
  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);

  // GLB 12-byte header
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true); // version 2
  view.setUint32(8, totalLength, true);

  // Chunk 0: JSON
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  glb.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i += 1) {
    glb[20 + jsonRaw.byteLength + i] = 0x20; // ASCII space padding
  }

  // Chunk 1: BIN
  const binHeaderOffset = 20 + jsonLength;
  view.setUint32(binHeaderOffset, binByteOffset, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true); // "BIN\0"

  let cursor = binHeaderOffset + 8;
  for (const chunk of binChunks) {
    glb.set(chunk, cursor);
    cursor += chunk.byteLength;
  }

  return glb;
}
