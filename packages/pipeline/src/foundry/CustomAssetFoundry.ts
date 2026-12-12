import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import { FoundryRigContractSchema, type MaterialRole } from "@mehan-studio/schema";
import * as THREE from "three";
import { z } from "zod";
import {
  type LocalAssetBankEntry,
  sanitizeLocalBankAssetId,
} from "../asset-bank/LocalAssetBank.js";
import {
  compileAuthoringToStrictSpec,
  extractJsonFromAiReply,
} from "./AuthoringCompiler.js";
import { buildFoundryShapeGeometry, DeclarativeFoundryShapeSchema } from "./FoundryShapes.js";
import {
  type FoundryValidationReport,
  validateStrictFoundrySpec,
} from "./FoundryValidator.js";

export interface PromotePartToJointOptions {
  sourceGlbBytes: Uint8Array;
  sourceCatalogEntry: CatalogPropEntry;
  partName: string;
  jointId?: string;
  jointType: "revolute" | "prismatic";
  axis: [number, number, number];
  min: number;
  max: number;
  initial?: number;
  customId?: string;
  customTitleEn?: string;
  customTitleId?: string;
  pinnedAtIso?: string;
}

/**
 * Level-1/2 Custom Foundry Remix: Non-destructively forks any `.glb` (from `sand3d-vault` or built-in catalog),
 * attaches a `revolute` hinge or `prismatic` slider joint onto a named sub-part node, and returns a
 * ready-to-save `LocalAssetBankEntry` + `.glb` binary for `custom-library/asset-bank/` (`0` vault mutation).
 */
export function promoteAssetPartToJoint(options: PromotePartToJointOptions): {
  entry: LocalAssetBankEntry;
  glbBytes: Uint8Array;
  jointId: string;
} {
  const src = options.sourceGlbBytes;
  if (src.byteLength < 28) {
    throw new Error("Invalid source .glb binary (too short).");
  }
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) {
    throw new Error("Invalid source .glb header magic/version.");
  }

  const jsonChunkLen = dv.getUint32(12, true);
  const jsonChunkType = dv.getUint32(16, true);
  if (jsonChunkType !== 0x4e4f534a || 20 + jsonChunkLen > src.byteLength) {
    throw new Error("Invalid source .glb JSON chunk.");
  }

  const jsonText = new TextDecoder("utf-8").decode(src.subarray(20, 20 + jsonChunkLen));
  const gltfDoc = JSON.parse(jsonText) as {
    nodes?: Array<Record<string, unknown>>;
    [k: string]: unknown;
  };
  const binTail = src.subarray(20 + jsonChunkLen);

  const nodes = Array.isArray(gltfDoc.nodes) ? gltfDoc.nodes : [];
  const targetNode =
    nodes.find((n) => n.name === options.partName) ??
    nodes.find(
      (n) =>
        typeof n.name === "string" &&
        n.name.toLowerCase() === options.partName.trim().toLowerCase(),
    );
  if (!targetNode) {
    throw new Error(
      `Sub-part '${options.partName}' not found in .glb nodes (${nodes.map((n) => String(n.name ?? "")).join(", ")}).`,
    );
  }

  const cleanPartSlug = options.partName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const jointId =
    options.jointId?.trim() ||
    `${cleanPartSlug || "part"}_${options.jointType === "prismatic" ? "slide" : "hinge"}`;

  const aLen = Math.hypot(options.axis[0], options.axis[1], options.axis[2]) || 1;
  const cleanAxis: [number, number, number] = [
    Number((options.axis[0] / aLen).toFixed(5)),
    Number((options.axis[1] / aLen).toFixed(5)),
    Number((options.axis[2] / aLen).toFixed(5)),
  ];
  const minVal = Math.min(options.min, options.max);
  const maxVal = Math.max(options.min, options.max);
  const initVal = Math.max(minVal, Math.min(maxVal, options.initial ?? 0));

  const prevExtras =
    typeof targetNode.extras === "object" && targetNode.extras !== null
      ? (targetNode.extras as Record<string, unknown>)
      : {};
  targetNode.extras = {
    ...prevExtras,
    s3d_joint: {
      id: jointId,
      type: options.jointType,
      axis: cleanAxis,
      min: Number(minVal.toFixed(5)),
      max: Number(maxVal.toFixed(5)),
      initial: Number(initVal.toFixed(5)),
    },
  };

  const nextJsonBytes = new TextEncoder().encode(JSON.stringify(gltfDoc));
  const pad = (4 - (nextJsonBytes.byteLength % 4)) % 4;
  const nextJsonChunkLen = nextJsonBytes.byteLength + pad;
  const totalLen = 20 + nextJsonChunkLen + binTail.byteLength;

  const outGlb = new Uint8Array(totalLen);
  const outDv = new DataView(outGlb.buffer);
  outDv.setUint32(0, 0x46546c67, true);
  outDv.setUint32(4, 2, true);
  outDv.setUint32(8, totalLen, true);
  outDv.setUint32(12, nextJsonChunkLen, true);
  outDv.setUint32(16, 0x4e4f534a, true);
  outGlb.set(nextJsonBytes, 20);
  for (let p = 0; p < pad; p += 1) {
    outGlb[20 + nextJsonBytes.byteLength + p] = 0x20;
  }
  outGlb.set(binTail, 20 + nextJsonChunkLen);

  const newId = sanitizeLocalBankAssetId(
    options.customId || `${options.sourceCatalogEntry.id}-${cleanPartSlug || "rigged"}`,
  );
  const existingJoints = options.sourceCatalogEntry.joints ?? [];
  const mergedJoints = existingJoints.includes(jointId)
    ? existingJoints
    : [...existingJoints, jointId];

  const catalogEntry: CatalogPropEntry = {
    ...options.sourceCatalogEntry,
    id: newId,
    titleEn:
      options.customTitleEn?.trim() || `${options.sourceCatalogEntry.titleEn} (Rigged)`,
    titleId:
      options.customTitleId?.trim() || `${options.sourceCatalogEntry.titleId} (Bersendi)`,
    joints: mergedJoints,
    sourceOrigin: "local_bank",
    tags: Array.from(new Set(["local-bank", "rigged", ...options.sourceCatalogEntry.tags])).slice(
      0,
      18,
    ),
  };

  const entry: LocalAssetBankEntry = {
    catalogEntry,
    glbFileName: `glb/${newId}.glb`,
    byteLength: outGlb.byteLength,
    triangleCount: Math.max(12, Math.round(outGlb.byteLength / 36)),
    pinnedAtIso: options.pinnedAtIso ?? new Date().toISOString(),
  };

  return { entry, glbBytes: outGlb, jointId };
}

const HexColorIntSchema = z.preprocess((val) => {
  if (typeof val === "string") {
    const trimmed = val.trim();
    const hexMatch = /^(?:#|0x)([0-9a-fA-F]{6})$/.exec(trimmed);
    if (hexMatch) {
      return Number.parseInt(hexMatch[1]!, 16);
    }
    const shortHex = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
    if (shortHex) {
      const h = shortHex[1]!;
      return Number.parseInt(`${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`, 16);
    }
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) return Math.round(asNum);
  }
  return val;
}, z.number().int().min(0).max(0xffffff));

export { DeclarativeFoundryShapeSchema } from "./FoundryShapes.js";

/**
 * A part that moves on its own while the film plays (closed-form in time):
 * `spin` turns around its axis (fans, wheels, propellers, clock hands; `drive: "travel"` turns
 * only while the prop travels, by distance over `wheelRadiusM`), `crank` circles with a wheel
 * (coupling rods), `tread` runs around a track loop (tank tracks), `wave` ripples a flag's cloth,
 * `bob` floats up and down, `swing` rocks back and forth (pendulums, signs, lanterns).
 */
export const FoundryMechSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("spin"),
    axis: z.tuple([z.number(), z.number(), z.number()]),
    rateHz: z.number().min(-20).max(20).default(0.5),
    drive: z.enum(["always", "travel"]).default("always"),
    wheelRadiusM: z.number().positive().optional(),
  }),
  z.object({
    kind: z.literal("crank"),
    /** The plane the crank turns in: "yz" for wheels on an x axle, "xy" for a z axle. */
    plane: z.enum(["yz", "xy"]).default("yz"),
    radius: z.number().positive(),
    rateHz: z.number().min(-20).max(20).default(0.5),
    phaseDeg: z.number().default(0),
    drive: z.enum(["always", "travel"]).default("always"),
    wheelRadiusM: z.number().positive().optional(),
  }),
  z.object({
    kind: z.literal("tread"),
    index: z.number().int().nonnegative(),
    count: z.number().int().positive(),
    /** Track loop in the yz plane: straight length and end radius, centred on the node's parent. */
    length: z.number().positive(),
    radius: z.number().positive(),
    speedMps: z.number().min(-20).max(20).default(0.6),
    drive: z.enum(["always", "travel"]).default("always"),
  }),
  z.object({
    kind: z.literal("wave"),
    amplitude: z.number().min(0).max(1).default(0.12),
    rateHz: z.number().min(0).max(6).default(1.1),
  }),
  z.object({
    kind: z.literal("bob"),
    amplitude: z.number().min(0).max(2).default(0.05),
    rateHz: z.number().min(0).max(6).default(0.4),
  }),
  z.object({
    kind: z.literal("swing"),
    axis: z.tuple([z.number(), z.number(), z.number()]),
    amplitudeDeg: z.number().min(0).max(90).default(12),
    /** Up to 20 Hz: an insect's wings beat. */
    rateHz: z.number().min(0).max(20).default(0.6),
  }),
]);

/** Authoring form: fields with defaults may be left out. */
export type FoundryMech = z.input<typeof FoundryMechSchema>;

export interface DeclarativeFoundryNode {
  name: string;
  translation?: [number, number, number];
  rotationDeg?: [number, number, number];
  scale?: [number, number, number];
  shape?: z.infer<typeof DeclarativeFoundryShapeSchema>;
  material?: {
    role: MaterialRole;
    tintHex: number;
    roughness?: number;
    metallic?: number;
    clearcoat?: number;
    opacity?: number;
    emissiveIntensity?: number;
  };
  joint?: {
    id: string;
    type: "revolute" | "prismatic";
    axis: [number, number, number];
    min: number;
    max: number;
    initial?: number;
  };
  light?: {
    colorHex: number;
    intensity: number;
    distance?: number;
  };
  explodeVec?: [number, number, number];
  mech?: FoundryMech;
  children?: DeclarativeFoundryNode[];
}

export const DeclarativeFoundryNodeSchema: z.ZodType<DeclarativeFoundryNode> = z.lazy(() =>
  z.object({
    name: z.string().min(1),
    translation: z.tuple([z.number(), z.number(), z.number()]).optional(),
    rotationDeg: z.tuple([z.number(), z.number(), z.number()]).optional(),
    scale: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional(),
    shape: DeclarativeFoundryShapeSchema.optional(),
    material: z
      .object({
        role: z.enum([
          "skin",
          "fabric",
          "wood",
          "metal",
          "glass",
          "liquid",
          "stone",
          "paper",
          "emissive",
        ]),
        tintHex: HexColorIntSchema,
        roughness: z.number().min(0).max(1).optional(),
        metallic: z.number().min(0).max(1).optional(),
        clearcoat: z.number().min(0).max(1).optional(),
        opacity: z.number().min(0.02).max(1).optional(),
        emissiveIntensity: z.number().min(0).max(5).optional(),
      })
      .optional(),
    joint: z
      .object({
        id: z.string().min(1),
        type: z.enum(["revolute", "prismatic"]),
        axis: z.tuple([z.number(), z.number(), z.number()]),
        min: z.number(),
        max: z.number(),
        initial: z.number().optional(),
      })
      .optional(),
    light: z
      .object({
        colorHex: HexColorIntSchema,
        intensity: z.number().positive().max(4),
        distance: z.number().positive().optional(),
      })
      .optional(),
    explodeVec: z.tuple([z.number(), z.number(), z.number()]).optional(),
    mech: FoundryMechSchema.optional(),
    children: z.array(DeclarativeFoundryNodeSchema).optional(),
  }),
);

export const DeclarativeFoundrySpecSchema = z.object({
  id: z.string().min(1),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  category: z
    .enum(["furniture", "laboratory", "nature", "street", "vehicle", "artifact"])
    .default("artifact"),
  tags: z.array(z.string().min(1)).default(["custom", "foundry"]),
  rig: FoundryRigContractSchema.optional(),
  sockets: z
    .record(
      z.string(),
      z.object({
        position: z.tuple([z.number(), z.number(), z.number()]),
        rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
      }),
    )
    .optional(),
  rootNodes: z.array(DeclarativeFoundryNodeSchema).min(1),
});

export type DeclarativeFoundrySpec = z.infer<typeof DeclarativeFoundrySpecSchema>;

export interface CompiledFoundryBankRecord {
  entry: LocalAssetBankEntry;
  glbBytes: Uint8Array;
  authoringSpec: Record<string, unknown>;
  strictSpec: DeclarativeFoundrySpec;
  validation: FoundryValidationReport;
}

/**
 * Level-2 Pure-TypeScript Declarative Custom Foundry (`0` Python/Blender required):
 * Accepts either a `v5` Authoring JSON (`humanoidRig`, `boneMeshes`, `mirrorX`, `at`, `#RRGGBB`)
 * or a Strict `DeclarativeFoundrySpec` and compiles it into a grounded 3-Level `.glb` + `LocalAssetBankEntry`.
 */
export function compileDeclarativeFoundrySpecToBankRecord(
  rawSpecInput: DeclarativeFoundrySpec | unknown,
): CompiledFoundryBankRecord {
  const parsedInput =
    typeof rawSpecInput === "string" ? extractJsonFromAiReply(rawSpecInput) : rawSpecInput;
  if (!parsedInput || typeof parsedInput !== "object" || Array.isArray(parsedInput)) {
    throw new Error("Expected a JSON object for DeclarativeFoundrySpec.");
  }
  const authoringSpec = JSON.parse(JSON.stringify(parsedInput)) as Record<string, unknown>;
  const expandedStrict = compileAuthoringToStrictSpec(authoringSpec);
  const spec = DeclarativeFoundrySpecSchema.parse(expandedStrict);
  const validation = validateStrictFoundrySpec(spec);
  const id = sanitizeLocalBankAssetId(spec.id);

  const gltfNodes: Array<Record<string, unknown>> = [];
  const gltfMeshes: Array<Record<string, unknown>> = [];
  const gltfMaterials: Array<Record<string, unknown>> = [];
  const gltfAccessors: Array<Record<string, unknown>> = [];
  const gltfBufferViews: Array<Record<string, unknown>> = [];
  const binChunks: Uint8Array[] = [];
  let binByteOffset = 0;
  let triangleCount = 0;

  const jointIds: string[] = [];
  const partIds: string[] = [];
  const discoveredNodeSockets: Record<
    string,
    { position: [number, number, number]; rotationDeg: [number, number, number] }
  > = {};
  let primaryRole: MaterialRole = "wood";
  let hasPrimaryRole = false;

  let globalMinX = Infinity;
  let globalMinY = Infinity;
  let globalMinZ = Infinity;
  let globalMaxX = -Infinity;
  let globalMaxY = -Infinity;
  let globalMaxZ = -Infinity;

  const appendBin = (bytes: Uint8Array, target?: number): number => {
    const pad = (4 - (binByteOffset % 4)) % 4;
    if (pad > 0) {
      binChunks.push(new Uint8Array(pad));
      binByteOffset += pad;
    }
    const idx = gltfBufferViews.length;
    gltfBufferViews.push({
      buffer: 0,
      byteOffset: binByteOffset,
      byteLength: bytes.byteLength,
      ...(target !== undefined ? { target } : {}),
    });
    binChunks.push(bytes);
    binByteOffset += bytes.byteLength;
    return idx;
  };

  const matKeyMap = new Map<string, number>();
  const getMatIdx = (matSpec?: DeclarativeFoundryNode["material"]): number => {
    const m = matSpec ?? { role: "stone" as MaterialRole, tintHex: 0xcbd5e1 };
    if (!hasPrimaryRole) {
      primaryRole = m.role;
      hasPrimaryRole = true;
    }
    const key = JSON.stringify(m);
    const hit = matKeyMap.get(key);
    if (hit !== undefined) return hit;

    const col = new THREE.Color(m.tintHex);
    const rough = m.roughness ?? (m.role === "metal" ? 0.28 : m.role === "glass" ? 0.08 : 0.65);
    const metal = m.metallic ?? (m.role === "metal" ? 0.85 : 0.04);
    const opacity = m.opacity ?? (m.role === "glass" ? 0.45 : 1);
    const clearcoat = m.clearcoat ?? (m.role === "glass" ? 1 : 0);

    const matObj: Record<string, unknown> = {
      name: `${m.role}_${m.tintHex.toString(16)}`,
      pbrMetallicRoughness: {
        baseColorFactor: [
          Number(col.r.toFixed(4)),
          Number(col.g.toFixed(4)),
          Number(col.b.toFixed(4)),
          Number(opacity.toFixed(4)),
        ],
        metallicFactor: Number(metal.toFixed(4)),
        roughnessFactor: Number(rough.toFixed(4)),
      },
      doubleSided: true,
      ...(opacity < 0.995 ? { alphaMode: "BLEND" } : {}),
      extras: {
        materialRole: m.role,
        tintHex: m.tintHex,
        pbrAuthentic: true,
        pbrBaseColorLinear: [
          Number(col.r.toFixed(4)),
          Number(col.g.toFixed(4)),
          Number(col.b.toFixed(4)),
        ],
        pbrRoughness: Number(rough.toFixed(4)),
        pbrMetallic: Number(metal.toFixed(4)),
        pbrClearcoat: Number(clearcoat.toFixed(4)),
        pbrClearcoatRoughness: 0.12,
        pbrIor: 1.5,
        ...(opacity < 0.995 ? { opacity: Number(opacity.toFixed(4)) } : {}),
        ...(m.emissiveIntensity ? { emissiveIntensity: m.emissiveIntensity } : {}),
      },
    };
    const idx = gltfMaterials.length;
    gltfMaterials.push(matObj);
    matKeyMap.set(key, idx);
    return idx;
  };

  const emitNode = (node: DeclarativeFoundryNode, parentMat: THREE.Matrix4): number => {
    partIds.push(node.name);
    const t = node.translation ?? [0, 0, 0];
    const rDeg = node.rotationDeg ?? [0, 0, 0];
    const s = node.scale ?? [1, 1, 1];
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        (rDeg[0] * Math.PI) / 180,
        (rDeg[1] * Math.PI) / 180,
        (rDeg[2] * Math.PI) / 180,
      ),
    );
    const localMat = new THREE.Matrix4().compose(
      new THREE.Vector3(...t),
      q,
      new THREE.Vector3(...s),
    );
    if (node.joint?.initial) {
      const al = Math.hypot(...node.joint.axis) || 1;
      const ax = new THREE.Vector3(
        node.joint.axis[0] / al,
        node.joint.axis[1] / al,
        node.joint.axis[2] / al,
      );
      if (node.joint.type === "prismatic") {
        localMat.multiply(
          new THREE.Matrix4().makeTranslation(
            ax.x * node.joint.initial,
            ax.y * node.joint.initial,
            ax.z * node.joint.initial,
          ),
        );
      } else {
        localMat.multiply(new THREE.Matrix4().makeRotationAxis(ax, node.joint.initial));
      }
    }
    const worldMat = parentMat.clone().multiply(localMat);
    if (!node.shape && /^socket_/i.test(node.name)) {
      const sp = new THREE.Vector3().setFromMatrixPosition(worldMat);
      const cleanPos: [number, number, number] = [
        Number(sp.x.toFixed(4)),
        Number(sp.y.toFixed(4)),
        Number(sp.z.toFixed(4)),
      ];
      discoveredNodeSockets[node.name] = { position: cleanPos, rotationDeg: [0, 0, 0] };
      const shortName = node.name.replace(/^socket_/i, "");
      if (shortName) {
        discoveredNodeSockets[shortName] = { position: cleanPos, rotationDeg: [0, 0, 0] };
      }
    }

    const nodeObj: Record<string, unknown> = { name: node.name };
    if (Math.hypot(t[0], t[1], t[2]) > 1e-6) nodeObj.translation = t;
    if (Math.hypot(q.x, q.y, q.z) > 1e-6 || Math.abs(q.w - 1) > 1e-6) {
      nodeObj.rotation = [
        Number(q.x.toFixed(6)),
        Number(q.y.toFixed(6)),
        Number(q.z.toFixed(6)),
        Number(q.w.toFixed(6)),
      ];
    }
    if (Math.abs(s[0] - 1) > 1e-6 || Math.abs(s[1] - 1) > 1e-6 || Math.abs(s[2] - 1) > 1e-6) {
      nodeObj.scale = s;
    }

    if (node.shape) {
      const srcGeo = buildFoundryShapeGeometry(node.shape);
      const nonIdx = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      srcGeo.dispose();
      if (!nonIdx.getAttribute("normal")) nonIdx.computeVertexNormals();
      const posAttr = nonIdx.getAttribute("position");
      const normAttr = nonIdx.getAttribute("normal");

      const unique = new Map<string, number>();
      const outPos: number[] = [];
      const outNorm: number[] = [];
      const outIdx: number[] = [];
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      const vWorld = new THREE.Vector3();

      for (let i = 0; i < posAttr.count; i += 1) {
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const wk = `${Math.round(px * 10000)},${Math.round(py * 10000)},${Math.round(pz * 10000)}|${Math.round(nx * 100)},${Math.round(ny * 100)},${Math.round(nz * 100)}`;
        let wi = unique.get(wk);
        if (wi === undefined) {
          wi = outPos.length / 3;
          unique.set(wk, wi);
          outPos.push(px, py, pz);
          outNorm.push(nx, ny, nz);
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (pz < minZ) minZ = pz;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
          if (pz > maxZ) maxZ = pz;

          vWorld.set(px, py, pz).applyMatrix4(worldMat);
          if (vWorld.x < globalMinX) globalMinX = vWorld.x;
          if (vWorld.y < globalMinY) globalMinY = vWorld.y;
          if (vWorld.z < globalMinZ) globalMinZ = vWorld.z;
          if (vWorld.x > globalMaxX) globalMaxX = vWorld.x;
          if (vWorld.y > globalMaxY) globalMaxY = vWorld.y;
          if (vWorld.z > globalMaxZ) globalMaxZ = vWorld.z;
        }
        outIdx.push(wi);
      }
      nonIdx.dispose();

      triangleCount += Math.floor(outIdx.length / 3);
      const vCount = outPos.length / 3;
      const posArr = new Float32Array(outPos);
      const normArr = new Float32Array(outNorm);
      const idxArr = vCount <= 65535 ? new Uint16Array(outIdx) : new Uint32Array(outIdx);

      const posAcc = gltfAccessors.length;
      gltfAccessors.push({
        bufferView: appendBin(new Uint8Array(posArr.buffer), 34962),
        componentType: 5126,
        count: vCount,
        type: "VEC3",
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      });
      const normAcc = gltfAccessors.length;
      gltfAccessors.push({
        bufferView: appendBin(new Uint8Array(normArr.buffer), 34962),
        componentType: 5126,
        count: vCount,
        type: "VEC3",
      });
      const idxAcc = gltfAccessors.length;
      gltfAccessors.push({
        bufferView: appendBin(new Uint8Array(idxArr.buffer), 34963),
        componentType: idxArr instanceof Uint16Array ? 5123 : 5125,
        count: idxArr.length,
        type: "SCALAR",
      });

      const meshIdx = gltfMeshes.length;
      gltfMeshes.push({
        primitives: [
          {
            attributes: { POSITION: posAcc, NORMAL: normAcc },
            indices: idxAcc,
            material: getMatIdx(node.material),
            mode: 4,
          },
        ],
      });
      nodeObj.mesh = meshIdx;
    }

    const extras: Record<string, unknown> = {
      castShadow: true,
      receiveShadow: true,
      s3d_part: node.name,
      explodeVec: node.explodeVec ?? [0, 0.14, 0],
    };
    if (node.joint) {
      jointIds.push(node.joint.id);
      const al = Math.hypot(...node.joint.axis) || 1;
      extras.s3d_joint = {
        id: node.joint.id,
        type: node.joint.type,
        axis: [node.joint.axis[0] / al, node.joint.axis[1] / al, node.joint.axis[2] / al],
        min: Math.min(node.joint.min, node.joint.max),
        max: Math.max(node.joint.min, node.joint.max),
        initial: node.joint.initial ?? 0,
      };
    }
    if (node.mech) extras.s3d_mech = node.mech;
    if (node.light) {
      extras.s3d_light = {
        colorHex: node.light.colorHex,
        intensity: node.light.intensity,
        distance: node.light.distance ?? 2.4,
      };
    }
    nodeObj.extras = extras;

    const myIdx = gltfNodes.length;
    gltfNodes.push(nodeObj);

    if (node.children?.length) {
      nodeObj.children = node.children.map((ch) => emitNode(ch, worldMat));
    }
    return myIdx;
  };

  const identity = new THREE.Matrix4();
  const rootIndices = spec.rootNodes.map((rn) => emitNode(rn, identity));

  // Snap root nodes so lowest Y sits flush at y = 0
  if (Number.isFinite(globalMinY) && Math.abs(globalMinY) > 1e-4) {
    const dy = -globalMinY;
    for (const ri of rootIndices) {
      const rn = gltfNodes[ri]!;
      const curT = (rn.translation as [number, number, number] | undefined) ?? [0, 0, 0];
      rn.translation = [curT[0], Number((curT[1] + dy).toFixed(5)), curT[2]];
    }
    for (const sock of Object.values(discoveredNodeSockets)) {
      sock.position = [
        sock.position[0],
        Number((sock.position[1] + dy).toFixed(4)),
        sock.position[2],
      ];
    }
    globalMaxY += dy;
    globalMinY = 0;
  }

  const padEnd = (4 - (binByteOffset % 4)) % 4;
  if (padEnd > 0) {
    binChunks.push(new Uint8Array(padEnd));
    binByteOffset += padEnd;
  }
  const binBuffer = new Uint8Array(binByteOffset);
  let cursor = 0;
  for (const c of binChunks) {
    binBuffer.set(c, cursor);
    cursor += c.byteLength;
  }

  const gltfDoc = {
    asset: {
      version: "2.0",
      generator: "Mehan Studio Custom 3-Level Foundry v2.0",
    },
    scene: 0,
    scenes: [{ name: id, nodes: rootIndices }],
    nodes: gltfNodes,
    meshes: gltfMeshes,
    materials: gltfMaterials,
    accessors: gltfAccessors,
    bufferViews: gltfBufferViews,
    buffers: [{ byteLength: binBuffer.byteLength }],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltfDoc));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const totalLen = 20 + jsonChunkLen + 8 + binBuffer.byteLength;
  const glbBytes = new Uint8Array(totalLen);
  const dv = new DataView(glbBytes.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonChunkLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glbBytes.set(jsonBytes, 20);
  for (let p = 0; p < jsonPad; p += 1) {
    glbBytes[20 + jsonBytes.byteLength + p] = 0x20;
  }
  dv.setUint32(20 + jsonChunkLen, binBuffer.byteLength, true);
  dv.setUint32(20 + jsonChunkLen + 4, 0x004e4942, true);
  glbBytes.set(binBuffer, 20 + jsonChunkLen + 8);

  const w = Number(Math.max(0.05, Number.isFinite(globalMaxX) ? globalMaxX - globalMinX : 0.4).toFixed(4));
  const h = Number(Math.max(0.05, Number.isFinite(globalMaxY) ? globalMaxY - globalMinY : 0.4).toFixed(4));
  const d = Number(Math.max(0.05, Number.isFinite(globalMaxZ) ? globalMaxZ - globalMinZ : 0.4).toFixed(4));

  const mergedSockets: CatalogPropEntry["sockets"] = {
    top_surface: { position: [0, h, 0], rotationDeg: [0, 0, 0] },
    center: { position: [0, Number((h * 0.5).toFixed(4)), 0], rotationDeg: [0, 0, 0] },
    grip_point: { position: [0, Number((h * 0.5).toFixed(4)), 0], rotationDeg: [0, 0, 0] },
    ...discoveredNodeSockets,
    ...(spec.sockets ?? {}),
  };

  const catalogEntry: CatalogPropEntry = {
    id,
    titleEn: spec.titleEn,
    titleId: spec.titleId,
    category: spec.category,
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [w, h, d],
    primaryRole,
    ...(spec.rig ? { rig: spec.rig } : {}),
    sockets: mergedSockets,
    ...(jointIds.length > 0 ? { joints: jointIds } : {}),
    ...(partIds.length > 0 ? { parts: partIds.slice(0, 64) } : {}),
    recommendedMotions: ["pop_in", "drop_bounce", "tilt_reveal"],
    sourceOrigin: "local_bank",
    tags: Array.from(
      new Set([
        "local-bank",
        "custom-foundry",
        ...(spec.rig?.kind === "humanoid" ? ["character", "humanoid"] : []),
        ...spec.tags,
      ]),
    ).slice(0, 18),
  };

  return {
    entry: {
      catalogEntry,
      glbFileName: `glb/${id}.glb`,
      authoringFileName: `specs/${id}.authoring.json`,
      byteLength: glbBytes.byteLength,
      triangleCount: Math.max(1, triangleCount),
      pinnedAtIso: new Date().toISOString(),
    },
    glbBytes,
    authoringSpec,
    strictSpec: spec,
    validation,
  };
}

/**
 * Compiles either a single Authoring/Strict `DeclarativeFoundrySpec`, an array of specs,
 * `{ spec }` / `{ specs }` wrapper objects, or a raw AI Markdown reply into ready-to-save `CompiledFoundryBankRecord[]`.
 */
export function compileDeclarativeFoundryPayloadToBankRecords(
  rawPayloadInput: unknown,
): CompiledFoundryBankRecord[] {
  const rawPayload =
    typeof rawPayloadInput === "string"
      ? extractJsonFromAiReply(rawPayloadInput)
      : rawPayloadInput;
  const unwrapped =
    typeof rawPayload === "object" && rawPayload !== null && !Array.isArray(rawPayload)
      ? Array.isArray((rawPayload as { specs?: unknown }).specs)
        ? (rawPayload as { specs: unknown[] }).specs
        : (rawPayload as { spec?: unknown }).spec !== undefined
          ? (rawPayload as { spec: unknown }).spec
          : rawPayload
      : rawPayload;

  const list = Array.isArray(unwrapped) ? unwrapped : [unwrapped];
  if (list.length === 0) {
    throw new Error("Expected at least one DeclarativeFoundrySpec object.");
  }
  return list.map((item) => compileDeclarativeFoundrySpecToBankRecord(item));
}

export interface ImportExternalGlbOptions {
  glbBytes: Uint8Array;
  id?: string;
  fileName?: string;
  titleEn?: string;
  titleId?: string;
  category?: CatalogPropEntry["category"];
  tags?: string[];
  /** The file's up axis. glTF is Y-up; some CAD and scan exports are Z-up. Default "y". */
  upAxis?: "y" | "z";
  /** Scale the model to this height in metres (otherwise its units are detected). */
  targetHeightM?: number;
}

interface GlbJsonNode {
  name?: string;
  children?: number[];
  mesh?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  extras?: Record<string, unknown>;
}

interface GlbJsonDoc {
  scene?: number;
  scenes?: Array<{ name?: string; nodes?: number[] }>;
  nodes?: GlbJsonNode[];
  meshes?: Array<{ primitives?: Array<{ indices?: number; attributes?: Record<string, number> }> }>;
  accessors?: Array<{ count?: number; type?: string; min?: number[]; max?: number[] }>;
  [key: string]: unknown;
}

export interface NormalizedExternalGlb {
  glbBytes: Uint8Array;
  /** Width, height, depth in metres after normalisation. */
  dimensions: [number, number, number];
  /** Uniform scale applied (1 = already metres). */
  unitScale: number;
  triangleCount: number;
}

/** World bounds of a glTF scene: every primitive's box through its node's full transform. */
function glbSceneBounds(doc: GlbJsonDoc, rootNodes: readonly number[]): THREE.Box3 {
  const box = new THREE.Box3();
  const nodes = doc.nodes ?? [];
  const accessors = doc.accessors ?? [];
  const corner = new THREE.Vector3();
  const visit = (idx: number, parent: THREE.Matrix4, depth: number) => {
    const n = nodes[idx];
    if (!n || depth > 64) return;
    const local = new THREE.Matrix4();
    if (n.matrix?.length === 16) local.fromArray(n.matrix);
    else {
      local.compose(
        new THREE.Vector3(...((n.translation as [number, number, number] | undefined) ?? [0, 0, 0])),
        new THREE.Quaternion(...((n.rotation as [number, number, number, number] | undefined) ?? [0, 0, 0, 1])),
        new THREE.Vector3(...((n.scale as [number, number, number] | undefined) ?? [1, 1, 1])),
      );
    }
    const world = parent.clone().multiply(local);
    if (typeof n.mesh === "number") {
      for (const prim of doc.meshes?.[n.mesh]?.primitives ?? []) {
        const acc = typeof prim.attributes?.POSITION === "number" ? accessors[prim.attributes.POSITION] : undefined;
        if (acc?.min?.length !== 3 || acc.max?.length !== 3) continue;
        for (let c = 0; c < 8; c += 1) {
          corner.set(c & 1 ? acc.max[0]! : acc.min[0]!, c & 2 ? acc.max[1]! : acc.min[1]!, c & 4 ? acc.max[2]! : acc.min[2]!);
          box.expandByPoint(corner.applyMatrix4(world));
        }
      }
    }
    for (const ch of n.children ?? []) visit(ch, world, depth + 1);
  };
  for (const r of rootNodes) visit(r, new THREE.Matrix4(), 0);
  return box;
}

/**
 * Brings an outside `.glb` into the stage's conventions without touching its geometry: metres
 * (centimetre and millimetre exports are detected), Y up, and the pivot at the bottom centre
 * (standing on the floor, centred on its footprint). One wrapper root node carries the fix;
 * the binary chunk is copied unchanged, so skins, animations and `s3d_*` extras survive.
 */
export function normalizeExternalGlb(
  src: Uint8Array,
  options: { upAxis?: "y" | "z"; targetHeightM?: number } = {},
): NormalizedExternalGlb {
  if (src.byteLength < 28) throw new Error("Invalid .glb file (binary too short).");
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) {
    throw new Error("Invalid .glb header (expected glTF 2.0 binary).");
  }
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > src.byteLength) throw new Error("Corrupted .glb JSON chunk.");
  const doc = JSON.parse(new TextDecoder("utf-8").decode(src.subarray(20, 20 + jsonLen))) as GlbJsonDoc;
  const rest = src.subarray(20 + jsonLen);

  const sceneIdx = doc.scene ?? 0;
  const scene = doc.scenes?.[sceneIdx];
  const nodes = (doc.nodes ??= []);
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => n.children?.includes(i)));

  let triangleCount = 0;
  for (const mesh of doc.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const acc = typeof prim.indices === "number" ? doc.accessors?.[prim.indices] : typeof prim.attributes?.POSITION === "number" ? doc.accessors?.[prim.attributes.POSITION] : undefined;
      triangleCount += Math.floor((acc?.count ?? 0) / 3);
    }
  }

  // Orientation first (Z-up → Y-up is -90° about X), then measure.
  const rot = new THREE.Quaternion();
  if (options.upAxis === "z") rot.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const raw = glbSceneBounds(doc, roots);
  if (raw.isEmpty()) {
    return { glbBytes: src.slice(), dimensions: [0.6, 0.6, 0.6], unitScale: 1, triangleCount };
  }
  const rotM = new THREE.Matrix4().makeRotationFromQuaternion(rot);
  const turned = raw.clone().applyMatrix4(rotM);
  const size = turned.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z);
  let unitScale = 1;
  if (options.targetHeightM && options.targetHeightM > 0 && size.y > 1e-6) unitScale = options.targetHeightM / size.y;
  else if (longest > 400) unitScale = 0.001; // millimetres
  else if (longest > 40) unitScale = 0.01; // centimetres
  const centre = turned.getCenter(new THREE.Vector3());
  const translation = [-centre.x * unitScale, -turned.min.y * unitScale, -centre.z * unitScale];
  const identity = unitScale === 1 && rot.w === 1 && Math.hypot(...translation) < 1e-4;

  let glbBytes: Uint8Array;
  if (identity) {
    glbBytes = src.slice();
  } else {
    const wrapperIdx = nodes.length;
    nodes.push({
      name: "byoa_normalize",
      translation: translation.map((v) => +v.toFixed(6)),
      ...(rot.w !== 1 ? { rotation: [rot.x, rot.y, rot.z, rot.w].map((v) => +v.toFixed(8)) } : {}),
      ...(unitScale !== 1 ? { scale: [unitScale, unitScale, unitScale] } : {}),
      children: [...roots],
    });
    if (scene) scene.nodes = [wrapperIdx];
    else doc.scenes = [{ nodes: [wrapperIdx] }];
    const json = new TextEncoder().encode(JSON.stringify(doc));
    const pad = (4 - (json.byteLength % 4)) % 4;
    const chunkLen = json.byteLength + pad;
    glbBytes = new Uint8Array(20 + chunkLen + rest.byteLength);
    const out = new DataView(glbBytes.buffer);
    out.setUint32(0, 0x46546c67, true);
    out.setUint32(4, 2, true);
    out.setUint32(8, glbBytes.byteLength, true);
    out.setUint32(12, chunkLen, true);
    out.setUint32(16, 0x4e4f534a, true);
    glbBytes.set(json, 20);
    glbBytes.fill(0x20, 20 + json.byteLength, 20 + chunkLen);
    glbBytes.set(rest, 20 + chunkLen);
  }
  const dim = (v: number) => +Math.max(0.02, v * unitScale).toFixed(4);
  return { glbBytes, dimensions: [dim(size.x), dim(size.y), dim(size.z)], unitScale, triangleCount };
}

/**
 * Validates and ingests an external glTF 2.0 binary `.glb` (from Meshy, Tripo, Rodin, Blender, or `asset-previewer.html`)
 * into a sovereign `LocalAssetBankEntry` while preserving embedded `s3d_joint` hinges and `s3d_part` sub-parts.
 */
export function compileExternalGlbBytesToBankRecord(options: ImportExternalGlbOptions): {
  entry: LocalAssetBankEntry;
  glbBytes: Uint8Array;
} {
  const src = options.glbBytes;
  if (src.byteLength < 28) {
    throw new Error("Invalid .glb file (binary too short).");
  }
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) {
    throw new Error("Invalid .glb header (expected glTF 2.0 binary).");
  }
  const jsonChunkLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonChunkLen > src.byteLength) {
    throw new Error("Corrupted .glb JSON chunk.");
  }

  const gltfDoc = JSON.parse(
    new TextDecoder("utf-8").decode(src.subarray(20, 20 + jsonChunkLen)),
  ) as {
    nodes?: Array<{ name?: string; extras?: Record<string, unknown> }>;
    meshes?: Array<{ primitives?: Array<{ indices?: number; attributes?: Record<string, number> }> }>;
    accessors?: Array<{ count?: number; type?: string; min?: number[]; max?: number[] }>;
  };

  const baseSlug = (options.id || options.fileName?.replace(/\.glb$/i, "") || "external-ai-prop")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const id = sanitizeLocalBankAssetId(baseSlug || "external-ai-prop");
  const humanFallback = baseSlug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ") || "External 3D Asset";

  const joints: string[] = [];
  const parts: string[] = [];
  for (const node of gltfDoc.nodes ?? []) {
    if (node.name) parts.push(node.name);
    const j = node.extras?.s3d_joint as { id?: string } | undefined;
    if (j?.id && !joints.includes(j.id)) {
      joints.push(j.id);
    }
  }

  // Metres, Y up, pivot at the bottom centre (bounds through every node transform).
  const normalized = normalizeExternalGlb(src, {
    ...(options.upAxis ? { upAxis: options.upAxis } : {}),
    ...(options.targetHeightM ? { targetHeightM: options.targetHeightM } : {}),
  });
  const triangleCount = normalized.triangleCount;
  const [w, h, d] = normalized.dimensions.map((v) => Number(Math.max(0.08, v).toFixed(4))) as [number, number, number];

  const allowedCategories = new Set([
    "furniture",
    "laboratory",
    "nature",
    "street",
    "vehicle",
    "artifact",
  ]);
  const category: CatalogPropEntry["category"] =
    options.category && allowedCategories.has(options.category) ? options.category : "artifact";

  const copy = normalized.glbBytes;

  const catalogEntry: CatalogPropEntry = {
    id,
    titleEn: options.titleEn?.trim() || humanFallback,
    titleId: options.titleId?.trim() || options.titleEn?.trim() || humanFallback,
    category,
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [w, h, d],
    primaryRole: "stone",
    sockets: {
      top_surface: { position: [0, h, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, Number((h * 0.5).toFixed(4)), 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, Number((h * 0.5).toFixed(4)), 0], rotationDeg: [0, 0, 0] },
    },
    ...(joints.length > 0 ? { joints } : {}),
    ...(parts.length > 0 ? { parts: parts.slice(0, 32) } : {}),
    recommendedMotions: ["pop_in", "drop_bounce", "tilt_reveal"],
    sourceOrigin: "local_bank",
    tags: Array.from(new Set(["local-bank", "external-glb", ...(options.tags ?? [])])).slice(0, 18),
  };

  return {
    entry: {
      catalogEntry,
      glbFileName: `glb/${id}.glb`,
      byteLength: copy.byteLength,
      triangleCount: Math.max(12, triangleCount || Math.round(copy.byteLength / 36)),
      pinnedAtIso: new Date().toISOString(),
    },
    glbBytes: copy,
  };
}
