import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import type { MaterialRole } from "@mehan-studio/schema";
import * as THREE from "three";
import {
  encodeFoundryAssetToGlb,
  type FoundryAssetSpec,
  type FoundryMaterialSpec,
  type FoundryNodeSpec,
} from "./glbBinaryWriter.ts";

const req = createRequire(import.meta.url);

export interface Sand3dImportEntry {
  assetId: string;
  sourceFile: string;
  targetMajorDimensionM?: number;
  roleByMeshName?: Record<string, FoundryMaterialSpec>;
  defaultMaterial: FoundryMaterialSpec;
}

export const CURATED_SAND3D_APACHE_IMPORTS: readonly Sand3dImportEntry[] = [
  {
    assetId: "sand3d-chair",
    sourceFile: "start_chair.glb",
    targetMajorDimensionM: 0.88,
    defaultMaterial: { role: "wood", tintHex: 0x8b5a2b },
  },
  {
    assetId: "sand3d-lamp",
    sourceFile: "start_lamp.glb",
    targetMajorDimensionM: 0.46,
    defaultMaterial: { role: "metal", tintHex: 0xd97706 },
  },
  {
    assetId: "sand3d-gate",
    sourceFile: "start_gate.glb",
    targetMajorDimensionM: 1.65,
    defaultMaterial: { role: "wood", tintHex: 0x6b4423 },
  },
  {
    assetId: "sand3d-rack",
    sourceFile: "start_rack.glb",
    targetMajorDimensionM: 1.35,
    defaultMaterial: { role: "metal", tintHex: 0x475569 },
  },
  {
    assetId: "sand3d-pond",
    sourceFile: "start_pond.glb",
    targetMajorDimensionM: 2.4,
    defaultMaterial: { role: "stone", tintHex: 0x4d7c0f },
    roleByMeshName: {
      lawn: { role: "fabric", tintHex: 0x3f7d20 },
      water: { role: "liquid", tintHex: 0x0284c7, opacity: 0.84 },
    },
  },
  {
    assetId: "sand3d-boulder",
    sourceFile: "organic_rock.glb",
    targetMajorDimensionM: 1.15,
    defaultMaterial: { role: "stone", tintHex: 0x64748b },
  },
  {
    assetId: "sand3d-crystals",
    sourceFile: "glass_crystals.glb",
    targetMajorDimensionM: 0.62,
    defaultMaterial: { role: "glass", tintHex: 0x38bdf8, opacity: 0.56 },
    roleByMeshName: {
      ground: { role: "stone", tintHex: 0x334155 },
    },
  },
  {
    assetId: "sand3d-campfire",
    sourceFile: "fire_tongues.glb",
    targetMajorDimensionM: 0.72,
    defaultMaterial: { role: "emissive", tintHex: 0xf97316, emissiveIntensity: 1.8 },
    roleByMeshName: {
      char: { role: "wood", tintHex: 0x292524 },
      hearth: { role: "stone", tintHex: 0x57534e },
      core: { role: "emissive", tintHex: 0xfef08a, emissiveIntensity: 2.2 },
      tongue: { role: "emissive", tintHex: 0xf97316, emissiveIntensity: 1.7 },
    },
  },
  {
    assetId: "sand3d-moss-mound",
    sourceFile: "trees_moss.glb",
    targetMajorDimensionM: 1.45,
    defaultMaterial: { role: "fabric", tintHex: 0x15803d },
    roleByMeshName: {
      ground: { role: "stone", tintHex: 0x57534e },
      moss: { role: "fabric", tintHex: 0x228b22 },
    },
  },
];

async function loadDracoModule(repoRoot: string): Promise<any> {
  const dracoDir = path.join(
    repoRoot,
    "node_modules",
    "three",
    "examples",
    "jsm",
    "libs",
    "draco",
    "gltf",
  );
  const wrapperCode = readFileSync(path.join(dracoDir, "draco_wasm_wrapper.js"), "utf8");
  const wasmBinary = readFileSync(path.join(dracoDir, "draco_decoder.wasm"));
  const sandbox: Record<string, unknown> = {
    WebAssembly,
    console,
    process,
    Buffer,
    Uint8Array,
    Int8Array,
    Float32Array,
    Uint16Array,
    Uint32Array,
    Math,
    require: req,
    __dirname: dracoDir,
  };
  vm.runInNewContext(wrapperCode, sandbox);
  const factory = sandbox.DracoDecoderModule as (cfg: unknown) => void;
  return new Promise((resolve) => factory({ wasmBinary, onModuleLoaded: resolve }));
}

function inferRoleFromGltfMaterial(
  rawMat: Record<string, unknown> | undefined,
  fallback: FoundryMaterialSpec,
): FoundryMaterialSpec {
  if (!rawMat) return fallback;
  const pbr =
    typeof rawMat.pbrMetallicRoughness === "object" && rawMat.pbrMetallicRoughness !== null
      ? (rawMat.pbrMetallicRoughness as Record<string, unknown>)
      : undefined;
  const factor = Array.isArray(pbr?.baseColorFactor)
    ? (pbr.baseColorFactor as number[])
    : undefined;
  const metallic = typeof pbr?.metallicFactor === "number" ? pbr.metallicFactor : 0;
  const alphaMode = typeof rawMat.alphaMode === "string" ? rawMat.alphaMode : "OPAQUE";
  const emissive = Array.isArray(rawMat.emissiveFactor)
    ? (rawMat.emissiveFactor as number[])
    : [0, 0, 0];

  const tintHex = factor
    ? new THREE.Color(factor[0] ?? 0.6, factor[1] ?? 0.6, factor[2] ?? 0.6).getHex()
    : fallback.tintHex;
  const opacity = factor && typeof factor[3] === "number" ? factor[3] : 1;

  if ((emissive[0] ?? 0) + (emissive[1] ?? 0) + (emissive[2] ?? 0) > 0.2) {
    return { role: "emissive", tintHex, emissiveIntensity: 1.7 };
  }
  if (alphaMode === "BLEND" || opacity < 0.92) {
    return { role: "glass", tintHex, opacity: Math.max(0.35, opacity) };
  }
  if (metallic >= 0.45) {
    return { role: "metal", tintHex };
  }
  const role: MaterialRole = fallback.role;
  return { role, tintHex };
}

function decodeDracoPrimitiveToGeometry(
  dm: any,
  binChunk: Uint8Array,
  bv: { byteOffset?: number; byteLength: number },
  dracoExt: { attributes: Record<string, number> },
): THREE.BufferGeometry {
  const start = bv.byteOffset ?? 0;
  const slice = binChunk.subarray(start, start + bv.byteLength);
  const decoder = new dm.Decoder();
  const dbuf = new dm.DecoderBuffer();
  dbuf.Init(new Int8Array(slice.buffer, slice.byteOffset, slice.byteLength), slice.byteLength);

  const mesh = new dm.Mesh();
  const status = decoder.DecodeBufferToMesh(dbuf, mesh);
  if (!status.ok()) {
    const err = status.error_msg();
    dm.destroy(mesh);
    dm.destroy(dbuf);
    dm.destroy(decoder);
    throw new Error(`Draco decode failed: ${err}`);
  }

  const numPoints = mesh.num_points();
  const numFaces = mesh.num_faces();

  const readFloatAttr = (uniqueId: number | undefined, itemSize: number): Float32Array | null => {
    if (uniqueId === undefined) return null;
    const attr = decoder.GetAttributeByUniqueId(mesh, uniqueId);
    const dracoArr = new dm.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh, attr, dracoArr);
    const out = new Float32Array(numPoints * itemSize);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = dracoArr.GetValue(i);
    }
    dm.destroy(dracoArr);
    return out;
  };

  const positions = readFloatAttr(dracoExt.attributes.POSITION, 3);
  if (!positions) {
    dm.destroy(mesh);
    dm.destroy(dbuf);
    dm.destroy(decoder);
    throw new Error("Draco primitive missing POSITION attribute.");
  }
  const normals = readFloatAttr(dracoExt.attributes.NORMAL, 3);

  const indices =
    numPoints <= 65535 ? new Uint16Array(numFaces * 3) : new Uint32Array(numFaces * 3);
  const faceArr = new dm.DracoInt32Array();
  for (let f = 0; f < numFaces; f += 1) {
    decoder.GetFaceFromMesh(mesh, f, faceArr);
    indices[f * 3] = faceArr.GetValue(0);
    indices[f * 3 + 1] = faceArr.GetValue(1);
    indices[f * 3 + 2] = faceArr.GetValue(2);
  }
  dm.destroy(faceArr);
  dm.destroy(mesh);
  dm.destroy(dbuf);
  dm.destroy(decoder);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  if (normals) {
    geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  }
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  if (!normals) {
    geo.computeVertexNormals();
  }
  return geo;
}

export async function unpackAndNormalizeCuratedSand3dGlbs(repoRoot: string): Promise<
  Array<{
    assetId: string;
    dimensions: [number, number, number];
    byteLength: number;
  }>
> {
  const examplesDir = path.join(
    repoRoot,
    "extras",
    "_vendor-ref",
    "sand3d-main",
    "site",
    "assets",
    "examples",
  );
  const outDir = path.join(repoRoot, "tools", "asset-foundry", "external-glb");
  mkdirSync(outDir, { recursive: true });

  if (!existsSync(examplesDir)) {
    return [];
  }

  const dm = await loadDracoModule(repoRoot);
  const results: Array<{
    assetId: string;
    dimensions: [number, number, number];
    byteLength: number;
  }> = [];

  for (const entry of CURATED_SAND3D_APACHE_IMPORTS) {
    const srcPath = path.join(examplesDir, entry.sourceFile);
    if (!existsSync(srcPath)) continue;

    const buf = readFileSync(srcPath);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
      scenes?: Array<{ nodes?: number[] }>;
      nodes?: Array<{
        name?: string;
        mesh?: number;
        translation?: [number, number, number];
        rotation?: [number, number, number, number];
        scale?: [number, number, number];
        children?: number[];
      }>;
      meshes?: Array<{
        name?: string;
        primitives: Array<{
          material?: number;
          extensions?: {
            KHR_draco_mesh_compression?: {
              bufferView: number;
              attributes: Record<string, number>;
            };
          };
        }>;
      }>;
      materials?: Array<Record<string, unknown>>;
      bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
    };
    const binChunk = new Uint8Array(
      buf.buffer,
      buf.byteOffset + 20 + jsonLen + 8,
      buf.byteLength - (20 + jsonLen + 8),
    );

    const extractedParts: Array<{
      name: string;
      geometry: THREE.BufferGeometry;
      material: FoundryMaterialSpec;
    }> = [];

    const walkNode = (nodeIdx: number, parentMatrix: THREE.Matrix4) => {
      const node = gltf.nodes?.[nodeIdx];
      if (!node) return;
      const pos = new THREE.Vector3(...(node.translation ?? [0, 0, 0]));
      const quat = new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1]));
      const scl = new THREE.Vector3(...(node.scale ?? [1, 1, 1]));
      const localMat = new THREE.Matrix4().compose(pos, quat, scl);
      const worldMat = new THREE.Matrix4().multiplyMatrices(parentMatrix, localMat);

      if (node.mesh !== undefined) {
        const meshDef = gltf.meshes?.[node.mesh];
        if (meshDef) {
          for (let pIdx = 0; pIdx < meshDef.primitives.length; pIdx += 1) {
            const prim = meshDef.primitives[pIdx]!;
            const dracoExt = prim.extensions?.KHR_draco_mesh_compression;
            if (!dracoExt) continue;
            const bv = gltf.bufferViews?.[dracoExt.bufferView];
            if (!bv) continue;
            const geo = decodeDracoPrimitiveToGeometry(dm, binChunk, bv, dracoExt);
            geo.applyMatrix4(worldMat);
            geo.computeVertexNormals();

            const rawName = (node.name ?? meshDef.name ?? `part_${pIdx}`).split(".")[0]!;
            const overrideMat = entry.roleByMeshName?.[rawName];
            const rawMat =
              prim.material !== undefined ? gltf.materials?.[prim.material] : undefined;
            const matSpec = overrideMat ?? inferRoleFromGltfMaterial(rawMat, entry.defaultMaterial);

            extractedParts.push({
              name: `${rawName}_${extractedParts.length}`,
              geometry: geo,
              material: matSpec,
            });
          }
        }
      }

      for (const childIdx of node.children ?? []) {
        walkNode(childIdx, worldMat);
      }
    };

    const rootIdxs = gltf.scenes?.[0]?.nodes ?? [];
    const identity = new THREE.Matrix4();
    for (const rIdx of rootIdxs) {
      walkNode(rIdx, identity);
    }

    if (extractedParts.length === 0) continue;

    // Compute aggregate bounding box, scale to targetMajorDimensionM if requested, snap minY = 0 & center X/Z
    const box = new THREE.Box3();
    for (const part of extractedParts) {
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) {
        box.union(part.geometry.boundingBox);
      }
    }
    const size = new THREE.Vector3();
    box.getSize(size);
    const major = Math.max(1e-4, size.x, size.y, size.z);
    const scaleFactor = entry.targetMajorDimensionM ? entry.targetMajorDimensionM / major : 1;

    const shiftX = -((box.min.x + box.max.x) * 0.5);
    const shiftY = -box.min.y;
    const shiftZ = -((box.min.z + box.max.z) * 0.5);

    const normBox = new THREE.Box3();
    const rootNodes: FoundryNodeSpec[] = extractedParts.map((part) => {
      part.geometry.translate(shiftX, shiftY, shiftZ);
      if (Math.abs(scaleFactor - 1) > 1e-4) {
        part.geometry.scale(scaleFactor, scaleFactor, scaleFactor);
      }
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) {
        normBox.union(part.geometry.boundingBox);
      }
      return {
        name: part.name,
        geometry: part.geometry,
        material: part.material,
        castShadow: true,
        receiveShadow: true,
      };
    });

    const finalSize = new THREE.Vector3();
    normBox.getSize(finalSize);
    const spec: FoundryAssetSpec = {
      assetId: entry.assetId,
      copyright: "Copyright (c) Sand.ai (Sandflow/sand3d) — Licensed under Apache-2.0",
      rootNodes,
    };
    const glbBytes = encodeFoundryAssetToGlb(spec);
    for (const part of extractedParts) part.geometry.dispose();

    writeFileSync(path.join(outDir, `${entry.assetId}.glb`), glbBytes);
    results.push({
      assetId: entry.assetId,
      dimensions: [
        Number(finalSize.x.toFixed(2)),
        Number(finalSize.y.toFixed(2)),
        Number(finalSize.z.toFixed(2)),
      ],
      byteLength: glbBytes.byteLength,
    });
  }

  return results;
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  unpackAndNormalizeCuratedSand3dGlbs(repoRoot).then((items) => {
    for (const it of items) {
      console.log(
        `[sand3d-import] ${it.assetId}.glb -> dims=[${it.dimensions.join(", ")}]m (${(
          it.byteLength / 1024
        ).toFixed(1)} KB)`,
      );
    }
  });
}
