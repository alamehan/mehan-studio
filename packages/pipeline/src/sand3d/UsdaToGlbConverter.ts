import type { MaterialRole } from "@mehan-studio/schema";

export interface ConvertedSand3dJointInfo {
  id: string;
  type: "revolute" | "prismatic";
  axis: [number, number, number];
  min: number;
  max: number;
  mimicJoint?: string;
  mimicRatio?: number;
}

export interface UsdaToGlbConvertOptions {
  assetId?: string;
  /**
   * Snap lowest world vertex to `y = 0` and center X/Z footprint at `(0, 0)` so semantic
   * `ground` and `surface` placements in Mehan Studio land flush without floating or sinking.
   * Defaults to `true`.
   */
  snapToGroundAndCenterXZ?: boolean;
  /**
   * Optional maximum major dimension in metres (clamps rogue CAD millimetre-unit outliers).
   * Defaults to `6.5` metres (`minMajorDim = 0.05` metres).
   */
  maxStageDimensionM?: number;
  /**
   * Optional triangle budget cap for `LOD_CINEMA` on ultra-dense organic megameshes (defaults to `24000`).
   */
  maxCinemaTriangles?: number;
  /**
   * Emit a lightweight `<= 1,400`-triangle `glbProxyBytes` when `triangleCount > 2500` (defaults to `true`).
   */
  generateLodProxy?: boolean;
}

export interface UsdaToGlbConversionResult {
  assetId: string;
  defaultPrim: string;
  glbBytes: Uint8Array;
  glbProxyBytes?: Uint8Array;
  proxyTriangleCount?: number;
  dimensions: [number, number, number];
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  triangleCount: number;
  materialCount: number;
  joints: ConvertedSand3dJointInfo[];
  parts: string[];
  embeddedLightsCount: number;
  sockets: Record<string, { position: [number, number, number]; rotationDeg: [number, number, number] }>;
}

interface ParsedUsdaLook {
  name: string;
  path: string;
  diffuseLinear: [number, number, number];
  roughness: number;
  metallic: number;
  opacity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  emissiveLinear: [number, number, number];
  role: MaterialRole;
  tintHex: number;
}

interface ParsedUsdaMesh {
  name: string;
  materialPath: string | null;
  faceVertexCounts: Int32Array;
  faceVertexIndices: Int32Array;
  points: Float32Array; // 3 floats per point
  normals: Float32Array; // 3 floats per corner (faceVarying) or per vertex
  uvs: Float32Array; // optional 2 floats per corner or per vertex
  displayColors: Float32Array; // optional 3 floats (constant, per vertex, or faceVarying)
}

interface ParsedUsdaLight {
  name: string;
  translateUsd: [number, number, number];
  colorLinear: [number, number, number];
  intensityRaw: number;
}

interface ParsedUsdaLink {
  name: string;
  path: string;
  translateUsd: [number, number, number];
  orientWxyzUsd: [number, number, number, number];
  meshes: ParsedUsdaMesh[];
}

interface ParsedUsdaJoint {
  name: string;
  kind: "revolute" | "prismatic";
  axisToken: "X" | "Y" | "Z";
  body0Path: string;
  body1Path: string;
  localPos0Usd: [number, number, number];
  localRot0WxyzUsd: [number, number, number, number];
  localRot1WxyzUsd: [number, number, number, number];
  lowerLimitRaw: number;
  upperLimitRaw: number;
  mimicJointName?: string;
  mimicCoef1?: number;
}

type Mat4 = Float64Array; // Column-major 4x4 matrix (OpenGL / glTF / Three.js convention)

function mat4Identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4FromQuatPos(
  qxyzw: [number, number, number, number],
  pos: [number, number, number],
): Mat4 {
  const [x, y, z, w] = qxyzw;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  const m = new Float64Array(16);
  m[0] = 1 - (yy + zz);
  m[1] = xy + wz;
  m[2] = xz - wy;
  m[3] = 0;

  m[4] = xy - wz;
  m[5] = 1 - (xx + zz);
  m[6] = yz + wx;
  m[7] = 0;

  m[8] = xz + wy;
  m[9] = yz - wx;
  m[10] = 1 - (xx + yy);
  m[11] = 0;

  m[12] = pos[0];
  m[13] = pos[1];
  m[14] = pos[2];
  m[15] = 1;
  return m;
}

function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4]!;
    const b1 = b[col * 4 + 1]!;
    const b2 = b[col * 4 + 2]!;
    const b3 = b[col * 4 + 3]!;
    out[col * 4] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + a[12]! * b3;
    out[col * 4 + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + a[13]! * b3;
    out[col * 4 + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + a[14]! * b3;
    out[col * 4 + 3] = a[3]! * b0 + a[7]! * b1 + a[11]! * b2 + a[15]! * b3;
  }
  return out;
}

function mat4InvertRigid(m: Mat4): Mat4 {
  // Transpose 3x3 orthonormal rotation + negate rotated translation
  const r00 = m[0]!;
  const r10 = m[1]!;
  const r20 = m[2]!;
  const r01 = m[4]!;
  const r11 = m[5]!;
  const r21 = m[6]!;
  const r02 = m[8]!;
  const r12 = m[9]!;
  const r22 = m[10]!;
  const tx = m[12]!;
  const ty = m[13]!;
  const tz = m[14]!;

  const inv = new Float64Array(16);
  inv[0] = r00;
  inv[1] = r01;
  inv[2] = r02;
  inv[4] = r10;
  inv[5] = r11;
  inv[6] = r12;
  inv[8] = r20;
  inv[9] = r21;
  inv[10] = r22;
  inv[12] = -(r00 * tx + r10 * ty + r20 * tz);
  inv[13] = -(r01 * tx + r11 * ty + r21 * tz);
  inv[14] = -(r02 * tx + r12 * ty + r22 * tz);
  inv[15] = 1;
  return inv;
}

function mat4ToPosQuatXyzw(m: Mat4): {
  pos: [number, number, number];
  quatXyzw: [number, number, number, number];
} {
  const pos: [number, number, number] = [m[12]!, m[13]!, m[14]!];
  const m00 = m[0]!;
  const m10 = m[1]!;
  const m20 = m[2]!;
  const m01 = m[4]!;
  const m11 = m[5]!;
  const m21 = m[6]!;
  const m02 = m[8]!;
  const m12 = m[9]!;
  const m22 = m[10]!;

  const trace = m00 + m11 + m22;
  let x = 0;
  let y = 0;
  let z = 0;
  let w = 1;

  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }

  const len = Math.hypot(x, y, z, w) || 1;
  return {
    pos,
    quatXyzw: [x / len, y / len, z / len, w / len],
  };
}

function rotateVecByQuatWxyz(
  v: [number, number, number],
  qwxyz: [number, number, number, number],
): [number, number, number] {
  const [w, qx, qy, qz] = qwxyz;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + w * tx + (qy * tz - qz * ty),
    vy + w * ty + (qz * tx - qx * tz),
    vz + w * tz + (qx * ty - qy * tx),
  ];
}

function linearToSrgb01(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308
    ? clamped * 12.92
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function linearRgbToHex(rgb: [number, number, number]): number {
  const r = Math.round(linearToSrgb01(rgb[0]) * 255);
  const g = Math.round(linearToSrgb01(rgb[1]) * 255);
  const b = Math.round(linearToSrgb01(rgb[2]) * 255);
  return (r << 16) | (g << 8) | b;
}

function inferMaterialRoleFromSand3dLook(
  name: string,
  metallic: number,
  roughness: number,
  opacity: number,
  emissive: [number, number, number],
): MaterialRole {
  const low = name.toLowerCase();
  if (emissive[0] + emissive[1] + emissive[2] > 0.12 || /lamp|glow|led|neon|flame|emiss/i.test(low)) {
    return "emissive";
  }
  if (opacity < 0.9 || /glass|lens|crystal|ice|acrylic|window/i.test(low)) {
    return "glass";
  }
  if (/water|liquid|oil|tea|coffee|wine/i.test(low)) {
    return "liquid";
  }
  if (/wood|oak|walnut|pine|birch|bamboo|timber|bark|cork/i.test(low)) {
    return "wood";
  }
  if (
    metallic >= 0.45 ||
    /steel|iron|brass|bronze|copper|gold|silver|alumin|chrome|titanium|metal|zinc|tin/i.test(low)
  ) {
    return "metal";
  }
  if (/paper|cardboard|parchment|page|canvas/i.test(low)) {
    return "paper";
  }
  if (/cloth|fabric|leather|velvet|wool|cotton|felt|leaf|foliage|grass|moss|rubber/i.test(low)) {
    return "fabric";
  }
  if (/skin|flesh/i.test(low)) {
    return "skin";
  }
  if (roughness >= 0.72 || /stone|rock|concrete|ceramic|clay|brick|marble|granite|sand|soil/i.test(low)) {
    return "stone";
  }
  return "stone";
}

function parseNumberTupleFast(raw: string): number[] {
  const matches = raw.match(/[-+]?(?:inf|\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)/gi);
  if (!matches) return [];
  const out = new Array<number>(matches.length);
  for (let i = 0; i < matches.length; i += 1) {
    const tok = matches[i]!;
    if (/^\+?inf$/i.test(tok)) out[i] = Infinity;
    else if (/^-inf$/i.test(tok)) out[i] = -Infinity;
    else out[i] = Number(tok);
  }
  return out;
}

function parseFloat32ArrayFast(bracketContent: string): Float32Array {
  // Fast linear scanner over `[(x, y, z), (x, y, z), ...]` avoiding huge regex allocations on 50K-vert meshes
  const len = bracketContent.length;
  let cap = Math.max(64, Math.floor(len / 7));
  let buf = new Float32Array(cap);
  let count = 0;
  let i = 0;

  while (i < len) {
    const code = bracketContent.charCodeAt(i);
    const isNumStart =
      (code >= 48 && code <= 57) || code === 45 || code === 43 || code === 46;
    if (!isNumStart) {
      i += 1;
      continue;
    }
    const start = i;
    i += 1;
    while (i < len) {
      const c = bracketContent.charCodeAt(i);
      if (
        (c >= 48 && c <= 57) ||
        c === 46 ||
        c === 45 ||
        c === 43 ||
        c === 101 ||
        c === 69
      ) {
        i += 1;
      } else {
        break;
      }
    }
    const val = Number(bracketContent.slice(start, i));
    if (!Number.isNaN(val)) {
      if (count >= buf.length) {
        const grown = new Float32Array(buf.length * 2);
        grown.set(buf);
        buf = grown;
      }
      buf[count] = val;
      count += 1;
    }
  }
  return buf.subarray(0, count);
}

function parseInt32ArrayFast(bracketContent: string): Int32Array {
  const len = bracketContent.length;
  let cap = Math.max(64, Math.floor(len / 3));
  let buf = new Int32Array(cap);
  let count = 0;
  let i = 0;

  while (i < len) {
    const code = bracketContent.charCodeAt(i);
    if ((code >= 48 && code <= 57) || code === 45) {
      let sign = 1;
      if (code === 45) {
        sign = -1;
        i += 1;
      }
      let val = 0;
      while (i < len) {
        const c = bracketContent.charCodeAt(i);
        if (c >= 48 && c <= 57) {
          val = val * 10 + (c - 48);
          i += 1;
        } else {
          break;
        }
      }
      if (count >= buf.length) {
        const grown = new Int32Array(buf.length * 2);
        grown.set(buf);
        buf = grown;
      }
      buf[count] = val * sign;
      count += 1;
    } else {
      i += 1;
    }
  }
  return buf.subarray(0, count);
}

/**
 * Pure TypeScript, zero-dependency `#usda 1.0 -> Khronos glTF 2.0 (.glb)` compiler tailored 1:1
 * to the `Sandflow/sand3d-*` specification (`sand3d/src/sand3d/usd.py`).
 *
 * Handles:
 * - `upAxis = "Z"` -> Three.js right-handed `Y-up` (`(x, y, z) -> (x, z, -y)`, quaternion `wxyz -> [x, z, -y, w]`)
 * - `faceVarying` per-corner crease normals welded into compact indexed `Uint16` / `Uint32` buffers
 * - Root-space `Scope "Geometry"` links reconstructed into true parent-child kinematic hierarchies via `Scope "Joints"`
 * - `PhysicsRevoluteJoint` (degrees -> radians) & `PhysicsPrismaticJoint` (metres) + `NewtonMimicAPI` gear ratios -> `s3d_joint`
 * - `Scope "Looks"` (`UsdPreviewSurface` linear RGB -> sRGB `tintHex` + semantic Mehan `MaterialRole`)
 * - Automatic ground contact (`minY = 0`), X/Z footprint centering, stage scale clamping, and `top_surface` socket generation.
 */
export function convertSand3dUsdaToGlb(
  usdaText: string,
  options: UsdaToGlbConvertOptions = {},
): UsdaToGlbConversionResult {
  if (!usdaText.includes("#usda")) {
    throw new Error("Invalid USDA input: missing '#usda' header.");
  }

  const headerSlice = usdaText.slice(0, 1200);
  const defaultPrimMatch = /defaultPrim\s*=\s*"([^"]+)"/.exec(headerSlice);
  const defaultPrim = defaultPrimMatch?.[1] ?? "sand3d_asset";
  const upAxisMatch = /upAxis\s*=\s*"([YZ])"/i.exec(headerSlice);
  const isZUp = (upAxisMatch?.[1]?.toUpperCase() ?? "Z") === "Z";
  const mpuMatch = /metersPerUnit\s*=\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/.exec(headerSlice);
  const metersPerUnit = mpuMatch ? Number(mpuMatch[1]) || 1 : 1;

  const toYUpVec = (v: [number, number, number], scale = 1): [number, number, number] =>
    isZUp
      ? [v[0] * scale, v[2] * scale, -v[1] * scale]
      : [v[0] * scale, v[1] * scale, v[2] * scale];

  const toYUpQuatXyzw = (wxyz: [number, number, number, number]): [number, number, number, number] => {
    const [w, x, y, z] = wxyz;
    const len = Math.hypot(w, x, y, z) || 1;
    const nw = w / len;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    return isZUp ? [nx, nz, -ny, nw] : [nx, ny, nz, nw];
  };

  const lines = usdaText.split(/\r?\n/);
  const links: ParsedUsdaLink[] = [];
  const joints: ParsedUsdaJoint[] = [];
  const lights: ParsedUsdaLight[] = [];
  const looks = new Map<string, ParsedUsdaLook>();

  type BlockCtx =
    | { kind: "root"; name: string }
    | { kind: "scope"; name: string }
    | { kind: "link"; link: ParsedUsdaLink }
    | { kind: "mesh"; mesh: ParsedUsdaMesh; link: ParsedUsdaLink }
    | { kind: "joint"; joint: ParsedUsdaJoint }
    | { kind: "material"; look: ParsedUsdaLook }
    | { kind: "shader"; look: ParsedUsdaLook }
    | { kind: "light"; light: ParsedUsdaLight }
    | { kind: "other" };

  const stack: BlockCtx[] = [];
  let pendingCtx: BlockCtx | null = null;
  let activeScope = "";

  for (let li = 0; li < lines.length; li += 1) {
    const trimmed = lines[li]!.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Detect `def <PrimType> "<Name>"` headers (which may span `(` apiSchemas `)` before `{`)
    const defMatch = /^def\s+([A-Za-z0-9_]+)\s+"([^"]+)"/.exec(trimmed);
    if (defMatch) {
      const primType = defMatch[1]!;
      const primName = defMatch[2]!;
      const topCtx = stack[stack.length - 1];

      if (primType === "Scope") {
        pendingCtx = { kind: "scope", name: primName };
      } else if (primType === "Xform" && stack.length === 0) {
        pendingCtx = { kind: "root", name: primName };
      } else if (primType === "Xform" && activeScope === "Geometry") {
        const link: ParsedUsdaLink = {
          name: primName,
          path: `/${defaultPrim}/Geometry/${primName}`,
          translateUsd: [0, 0, 0],
          orientWxyzUsd: [1, 0, 0, 0],
          meshes: [],
        };
        links.push(link);
        pendingCtx = { kind: "link", link };
      } else if (primType === "Mesh" && topCtx?.kind === "link") {
        const mesh: ParsedUsdaMesh = {
          name: primName,
          materialPath: null,
          faceVertexCounts: new Int32Array(0),
          faceVertexIndices: new Int32Array(0),
          points: new Float32Array(0),
          normals: new Float32Array(0),
          uvs: new Float32Array(0),
          displayColors: new Float32Array(0),
        };
        topCtx.link.meshes.push(mesh);
        pendingCtx = { kind: "mesh", mesh, link: topCtx.link };
      } else if (
        primType === "SphereLight" ||
        primType === "RectLight" ||
        primType === "DiskLight" ||
        primType === "CylinderLight"
      ) {
        const light: ParsedUsdaLight = {
          name: primName,
          translateUsd:
            topCtx?.kind === "link"
              ? [...topCtx.link.translateUsd]
              : [0, 0, 0],
          colorLinear: [1.0, 0.88, 0.68],
          intensityRaw: 1.0,
        };
        lights.push(light);
        pendingCtx = { kind: "light", light };
      } else if (
        (primType === "PhysicsRevoluteJoint" || primType === "PhysicsPrismaticJoint") &&
        activeScope === "Joints"
      ) {
        const joint: ParsedUsdaJoint = {
          name: primName,
          kind: primType === "PhysicsPrismaticJoint" ? "prismatic" : "revolute",
          axisToken: "X",
          body0Path: "",
          body1Path: "",
          localPos0Usd: [0, 0, 0],
          localRot0WxyzUsd: [1, 0, 0, 0],
          localRot1WxyzUsd: [1, 0, 0, 0],
          lowerLimitRaw: -Infinity,
          upperLimitRaw: Infinity,
        };
        joints.push(joint);
        pendingCtx = { kind: "joint", joint };
      } else if (primType === "Material" && activeScope === "Looks") {
        const lookPath = `/${defaultPrim}/Looks/${primName}`;
        const look: ParsedUsdaLook = {
          name: primName,
          path: lookPath,
          diffuseLinear: [0.68, 0.68, 0.7],
          roughness: 0.55,
          metallic: 0,
          opacity: 1,
          clearcoat: 0,
          clearcoatRoughness: 0.14,
          ior: 1.5,
          emissiveLinear: [0, 0, 0],
          role: "stone",
          tintHex: 0xb0b0b5,
        };
        looks.set(lookPath, look);
        pendingCtx = { kind: "material", look };
      } else if (primType === "Shader" && topCtx?.kind === "material") {
        pendingCtx = { kind: "shader", look: topCtx.look };
      } else {
        pendingCtx = { kind: "other" };
      }

      if (trimmed.endsWith("{")) {
        stack.push(pendingCtx);
        if (pendingCtx.kind === "scope") activeScope = pendingCtx.name;
        pendingCtx = null;
      }
      continue;
    }

    if (trimmed === "{") {
      const pushed = pendingCtx ?? { kind: "other" };
      stack.push(pushed);
      if (pushed.kind === "scope") activeScope = pushed.name;
      pendingCtx = null;
      continue;
    }

    if (trimmed === "}") {
      const popped = stack.pop();
      if (popped?.kind === "scope") {
        activeScope = "";
      }
      continue;
    }

    // Track inline dictionary/override blocks (e.g. `customData = {`, `variants = {`, `over "x" {`)
    // so their closing `}` pops the inner block rather than the enclosing `Scope`!
    if (trimmed.endsWith("{") && !trimmed.includes("}")) {
      stack.push({ kind: "other" });
      continue;
    }

    const cur = stack[stack.length - 1];
    if (!cur) continue;

    if (cur.kind === "link") {
      if (trimmed.includes("xformOp:translate") && trimmed.includes("=")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) {
          cur.link.translateUsd = [nums[0]!, nums[1]!, nums[2]!];
        }
      } else if (trimmed.includes("xformOp:orient") && trimmed.includes("=")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 4) {
          cur.link.orientWxyzUsd = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
        }
      }
    } else if (cur.kind === "mesh") {
      if (trimmed.startsWith("rel material:binding")) {
        const m = /<([^>]+)>/.exec(trimmed);
        if (m) cur.mesh.materialPath = m[1]!;
      } else if (trimmed.startsWith("int[] faceVertexCounts")) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.faceVertexCounts = parseInt32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      } else if (trimmed.startsWith("int[] faceVertexIndices")) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.faceVertexIndices = parseInt32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      } else if (trimmed.startsWith("point3f[] points")) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.points = parseFloat32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      } else if (trimmed.startsWith("normal3f[] normals")) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.normals = parseFloat32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      } else if (
        trimmed.includes("primvars:st") &&
        trimmed.includes("[") &&
        !trimmed.includes("indices")
      ) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.uvs = parseFloat32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      } else if (
        trimmed.includes("primvars:displayColor") &&
        trimmed.includes("[") &&
        !trimmed.includes("indices")
      ) {
        const eqIdx = trimmed.indexOf("=");
        const openIdx = trimmed.indexOf("[", eqIdx >= 0 ? eqIdx : 0);
        let chunk = openIdx >= 0 ? trimmed.slice(openIdx + 1) : "";
        while (!chunk.includes("]") && li + 1 < lines.length) {
          li += 1;
          chunk += " " + lines[li]!;
        }
        const endBracket = chunk.indexOf("]");
        cur.mesh.displayColors = parseFloat32ArrayFast(
          endBracket >= 0 ? chunk.slice(0, endBracket) : chunk,
        );
      }
    } else if (cur.kind === "joint") {
      if (trimmed.includes("physics:axis")) {
        const m = /"([XYZ])"/i.exec(trimmed);
        if (m) cur.joint.axisToken = m[1]!.toUpperCase() as "X" | "Y" | "Z";
      } else if (trimmed.includes("physics:body0")) {
        const m = /<([^>]+)>/.exec(trimmed);
        if (m) cur.joint.body0Path = m[1]!;
      } else if (trimmed.includes("physics:body1")) {
        const m = /<([^>]+)>/.exec(trimmed);
        if (m) cur.joint.body1Path = m[1]!;
      } else if (trimmed.includes("physics:localPos0")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) cur.joint.localPos0Usd = [nums[0]!, nums[1]!, nums[2]!];
      } else if (trimmed.includes("physics:localRot0")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 4) {
          cur.joint.localRot0WxyzUsd = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
        }
      } else if (trimmed.includes("physics:localRot1")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 4) {
          cur.joint.localRot1WxyzUsd = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
        }
      } else if (trimmed.includes("physics:lowerLimit")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.joint.lowerLimitRaw = nums[0]!;
      } else if (trimmed.includes("physics:upperLimit")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.joint.upperLimitRaw = nums[0]!;
      } else if (trimmed.includes("newton:mimicJoint")) {
        const m = /<([^>]+)>/.exec(trimmed);
        if (m) {
          const parts = m[1]!.split("/");
          cur.joint.mimicJointName = parts[parts.length - 1];
        }
      } else if (trimmed.includes("newton:mimicCoef1")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.joint.mimicCoef1 = nums[0]!;
      }
    } else if (cur.kind === "shader") {
      if (trimmed.includes("inputs:diffuseColor")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) cur.look.diffuseLinear = [nums[0]!, nums[1]!, nums[2]!];
      } else if (trimmed.includes("inputs:roughness")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.look.roughness = nums[0]!;
      } else if (trimmed.includes("inputs:metallic")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.look.metallic = nums[0]!;
      } else if (trimmed.includes("inputs:opacity")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.look.opacity = nums[0]!;
      } else if (trimmed.includes("inputs:clearcoatRoughness")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.look.clearcoatRoughness = nums[0]!;
      } else if (trimmed.includes("inputs:clearcoat") && !trimmed.includes("Roughness")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) cur.look.clearcoat = nums[0]!;
      } else if (trimmed.includes("inputs:ior")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1 && nums[0]! >= 1.0 && nums[0]! <= 3.0) cur.look.ior = nums[0]!;
      } else if (trimmed.includes("inputs:emissiveColor")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) cur.look.emissiveLinear = [nums[0]!, nums[1]!, nums[2]!];
      }
    } else if (cur.kind === "light") {
      if (trimmed.includes("xformOp:translate") && trimmed.includes("=")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) {
          cur.light.translateUsd = [nums[0]!, nums[1]!, nums[2]!];
        }
      } else if (trimmed.includes("inputs:color") && trimmed.includes("=")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 3) {
          cur.light.colorLinear = [nums[0]!, nums[1]!, nums[2]!];
        }
      } else if (trimmed.includes("inputs:intensity") && trimmed.includes("=")) {
        const nums = parseNumberTupleFast(trimmed.slice(trimmed.indexOf("=")));
        if (nums.length >= 1) {
          cur.light.intensityRaw = nums[0]!;
        }
      }
    }
  }

  for (const look of looks.values()) {
    look.tintHex = linearRgbToHex(look.diffuseLinear);
    look.role = inferMaterialRoleFromSand3dLook(
      look.name,
      look.metallic,
      look.roughness,
      look.opacity,
      look.emissiveLinear,
    );
  }

  // First compute Y-up world bounding box across all links & meshes to determine stage scale & ground snap
  const linkWorldMatYUp = new Map<string, Mat4>();
  let rawMinX = Infinity;
  let rawMinY = Infinity;
  let rawMinZ = Infinity;
  let rawMaxX = -Infinity;
  let rawMaxY = -Infinity;
  let rawMaxZ = -Infinity;

  for (const link of links) {
    const posY = toYUpVec(link.translateUsd, metersPerUnit);
    const quatY = toYUpQuatXyzw(link.orientWxyzUsd);
    const mat = mat4FromQuatPos(quatY, posY);
    linkWorldMatYUp.set(link.path, mat);

    for (const mesh of link.meshes) {
      const pts = mesh.points;
      for (let p = 0; p + 2 < pts.length; p += 3) {
        const lp = toYUpVec([pts[p]!, pts[p + 1]!, pts[p + 2]!], metersPerUnit);
        const wx = mat[0]! * lp[0] + mat[4]! * lp[1] + mat[8]! * lp[2] + mat[12]!;
        const wy = mat[1]! * lp[0] + mat[5]! * lp[1] + mat[9]! * lp[2] + mat[13]!;
        const wz = mat[2]! * lp[0] + mat[6]! * lp[1] + mat[10]! * lp[2] + mat[14]!;
        if (wx < rawMinX) rawMinX = wx;
        if (wy < rawMinY) rawMinY = wy;
        if (wz < rawMinZ) rawMinZ = wz;
        if (wx > rawMaxX) rawMaxX = wx;
        if (wy > rawMaxY) rawMaxY = wy;
        if (wz > rawMaxZ) rawMaxZ = wz;
      }
    }
  }

  if (!Number.isFinite(rawMinX)) {
    throw new Error(`USDA asset '${defaultPrim}' contains zero valid mesh vertices.`);
  }

  const rawSpanX = Math.max(1e-5, rawMaxX - rawMinX);
  const rawSpanY = Math.max(1e-5, rawMaxY - rawMinY);
  const rawSpanZ = Math.max(1e-5, rawMaxZ - rawMinZ);
  const rawMajor = Math.max(rawSpanX, rawSpanY, rawSpanZ);
  const maxAllowed = options.maxStageDimensionM ?? 6.5;

  let normScale = 1;
  if (rawMajor > maxAllowed) {
    normScale = maxAllowed / rawMajor;
  } else if (rawMajor < 0.04) {
    normScale = 0.25 / rawMajor;
  }

  const snapGround = options.snapToGroundAndCenterXZ !== false;
  const shiftX = snapGround ? -((rawMinX + rawMaxX) * 0.5) * normScale : 0;
  const shiftY = snapGround ? -rawMinY * normScale : 0;
  const shiftZ = snapGround ? -((rawMinZ + rawMaxZ) * 0.5) * normScale : 0;

  // Apply `normScale` + `[shiftX, shiftY, shiftZ]` to every link's world translation
  const scaledWorldMatByPath = new Map<string, Mat4>();
  for (const link of links) {
    const orig = linkWorldMatYUp.get(link.path) ?? mat4Identity();
    const m = new Float64Array(orig);
    m[12] = orig[12]! * normScale + shiftX;
    m[13] = orig[13]! * normScale + shiftY;
    m[14] = orig[14]! * normScale + shiftZ;
    scaledWorldMatByPath.set(link.path, m);
  }

  // Reconstruct parent->child hierarchy from `Scope "Joints"` (`body0` -> `body1`)
  const linkByPath = new Map(links.map((l) => [l.path, l]));
  const jointByChildPath = new Map<string, ParsedUsdaJoint>();
  const childrenByParentPath = new Map<string, string[]>();

  for (const j of joints) {
    if (!linkByPath.has(j.body0Path) || !linkByPath.has(j.body1Path)) continue;
    if (j.body0Path === j.body1Path) continue;
    if (jointByChildPath.has(j.body1Path)) continue;
    jointByChildPath.set(j.body1Path, j);
    const list = childrenByParentPath.get(j.body0Path) ?? [];
    list.push(j.body1Path);
    childrenByParentPath.set(j.body0Path, list);
  }

  // Break any accidental cycle in malformed CAD joints
  const rootLinkPaths: string[] = [];
  for (const link of links) {
    if (!jointByChildPath.has(link.path)) {
      rootLinkPaths.push(link.path);
    }
  }
  if (rootLinkPaths.length === 0 && links.length > 0) {
    jointByChildPath.delete(links[0]!.path);
    rootLinkPaths.push(links[0]!.path);
  }

  // Estimate raw triangle count so mega-meshes (>24K tris) auto-cluster smoothly to real-time 60fps
  let estimatedRawTriangles = 0;
  for (const link of links) {
    for (const m of link.meshes) {
      estimatedRawTriangles += Math.floor(m.faceVertexIndices.length / 3);
    }
  }
  const boundsMin: [number, number, number] = [
    Number((rawMinX * normScale + shiftX).toFixed(5)),
    Number((rawMinY * normScale + shiftY).toFixed(5)),
    Number((rawMinZ * normScale + shiftZ).toFixed(5)),
  ];
  const boundsMax: [number, number, number] = [
    Number((rawMaxX * normScale + shiftX).toFixed(5)),
    Number((rawMaxY * normScale + shiftY).toFixed(5)),
    Number((rawMaxZ * normScale + shiftZ).toFixed(5)),
  ];
  const dimensions: [number, number, number] = [
    Number(Math.max(0.02, boundsMax[0] - boundsMin[0]).toFixed(5)),
    Number(Math.max(0.02, boundsMax[1] - boundsMin[1]).toFixed(5)),
    Number(Math.max(0.02, boundsMax[2] - boundsMin[2]).toFixed(5)),
  ];
  const majorDimM = Math.max(0.1, dimensions[0], dimensions[1], dimensions[2]);
  const maxCinemaTris = options.maxCinemaTriangles ?? 24000;
  const totalVertexScale = metersPerUnit * normScale;
  const centerWorldY = ((rawMaxY - rawMinY) * normScale) * 0.5;
  const assetId = options.assetId ?? defaultPrim;

  // Select top <= 2 practical UsdLux lights (clamped intensity, shadowless runtime accent lights)
  const cappedLights = lights
    .filter((l) => Number.isFinite(l.intensityRaw) && l.intensityRaw > 0)
    .sort((a, b) => b.intensityRaw - a.intensityRaw)
    .slice(0, 2);

  const encodeGlbAtResolution = (
    posQuant: number,
    normQuant: number,
    dropCollapsedTris: boolean,
  ): {
    glb: Uint8Array;
    triangleCount: number;
    materialCount: number;
    joints: ConvertedSand3dJointInfo[];
    parts: string[];
    embeddedLightsCount: number;
  } => {
    const gltfNodes: Array<Record<string, unknown>> = [];
    const gltfMeshes: Array<Record<string, unknown>> = [];
    const gltfMaterials: Array<Record<string, unknown>> = [];
    const gltfAccessors: Array<Record<string, unknown>> = [];
    const gltfBufferViews: Array<Record<string, unknown>> = [];
    const binChunks: Uint8Array[] = [];
    let binByteOffset = 0;

    const appendBinChunk = (bytes: Uint8Array, target?: number): number => {
      const pad = (4 - (binByteOffset % 4)) % 4;
      if (pad > 0) {
        binChunks.push(new Uint8Array(pad));
        binByteOffset += pad;
      }
      const idx = gltfBufferViews.length;
      const view: Record<string, unknown> = {
        buffer: 0,
        byteOffset: binByteOffset,
        byteLength: bytes.byteLength,
      };
      if (target !== undefined) view.target = target;
      gltfBufferViews.push(view);
      binChunks.push(bytes);
      binByteOffset += bytes.byteLength;
      return idx;
    };

    const materialPathToIdx = new Map<string, number>();
    const getMaterialIndex = (matPath: string | null): number => {
      const key = matPath ?? "__default__";
      const hit = materialPathToIdx.get(key);
      if (hit !== undefined) return hit;

      const look = (matPath ? looks.get(matPath) : undefined) ?? {
        name: "default_surface",
        path: "__default__",
        diffuseLinear: [0.68, 0.69, 0.72] as [number, number, number],
        roughness: 0.58,
        metallic: 0.04,
        opacity: 1,
        clearcoat: 0,
        clearcoatRoughness: 0.14,
        ior: 1.5,
        emissiveLinear: [0, 0, 0] as [number, number, number],
        role: "stone" as MaterialRole,
        tintHex: 0xd4d6dc,
      };

      const matObj: Record<string, unknown> = {
        name: look.name,
        pbrMetallicRoughness: {
          baseColorFactor: [
            Number(look.diffuseLinear[0].toFixed(4)),
            Number(look.diffuseLinear[1].toFixed(4)),
            Number(look.diffuseLinear[2].toFixed(4)),
            Number(look.opacity.toFixed(4)),
          ],
          metallicFactor: Number(look.metallic.toFixed(4)),
          roughnessFactor: Number(look.roughness.toFixed(4)),
        },
        doubleSided: true,
        extras: {
          materialRole: look.role,
          tintHex: look.tintHex,
          pbrAuthentic: true,
          pbrBaseColorLinear: [
            Number(look.diffuseLinear[0].toFixed(4)),
            Number(look.diffuseLinear[1].toFixed(4)),
            Number(look.diffuseLinear[2].toFixed(4)),
          ],
          pbrRoughness: Number(look.roughness.toFixed(4)),
          pbrMetallic: Number(look.metallic.toFixed(4)),
          pbrClearcoat: Number(look.clearcoat.toFixed(4)),
          pbrClearcoatRoughness: Number(look.clearcoatRoughness.toFixed(4)),
          pbrIor: Number(look.ior.toFixed(4)),
          ...(look.opacity < 0.995 ? { opacity: Number(look.opacity.toFixed(4)) } : {}),
          ...(look.role === "emissive" ? { emissiveIntensity: 1.6 } : {}),
        },
      };
      if (look.opacity < 0.995) {
        matObj.alphaMode = "BLEND";
      }
      if (look.emissiveLinear[0] + look.emissiveLinear[1] + look.emissiveLinear[2] > 0.02) {
        matObj.emissiveFactor = look.emissiveLinear.map((c) => Number(Math.min(1, c).toFixed(4)));
      }

      const idx = gltfMaterials.length;
      gltfMaterials.push(matObj);
      materialPathToIdx.set(key, idx);
      return idx;
    };

    let totalTriangles = 0;
    const convertedJoints: ConvertedSand3dJointInfo[] = [];
    const partNamesSet = new Set<string>();

    const measureMeshesCentroidYUp = (meshes: readonly ParsedUsdaMesh[]): [number, number, number] => {
      let cMinX = Infinity;
      let cMinY = Infinity;
      let cMinZ = Infinity;
      let cMaxX = -Infinity;
      let cMaxY = -Infinity;
      let cMaxZ = -Infinity;
      for (const m of meshes) {
        const pts = m.points;
        for (let p = 0; p + 2 < pts.length; p += 3) {
          const py = toYUpVec([pts[p]!, pts[p + 1]!, pts[p + 2]!], totalVertexScale);
          if (py[0] < cMinX) cMinX = py[0];
          if (py[1] < cMinY) cMinY = py[1];
          if (py[2] < cMinZ) cMinZ = py[2];
          if (py[0] > cMaxX) cMaxX = py[0];
          if (py[1] > cMaxY) cMaxY = py[1];
          if (py[2] > cMaxZ) cMaxZ = py[2];
        }
      }
      if (!Number.isFinite(cMinX)) return [0, 0, 0];
      return [
        (cMinX + cMaxX) * 0.5,
        (cMinY + cMaxY) * 0.5,
        (cMinZ + cMaxZ) * 0.5,
      ];
    };

    const compileMeshPrimitives = (
      meshes: readonly ParsedUsdaMesh[],
      localPivotOffset: [number, number, number] = [0, 0, 0],
    ): number | undefined => {
      const primitives: Array<Record<string, unknown>> = [];

      for (const mesh of meshes) {
        const fvi = mesh.faceVertexIndices;
        const fvc = mesh.faceVertexCounts;
        const pts = mesh.points;
        const nrms = mesh.normals;
        const uvsRaw = mesh.uvs;
        const colsRaw = mesh.displayColors;
        if (fvi.length < 3 || pts.length < 9) continue;

        let cornerSlots: number[] | null = null;
        if (fvc.length > 0 && fvc.some((cnt) => cnt !== 3)) {
          cornerSlots = [];
          let cursor = 0;
          for (let fi = 0; fi < fvc.length; fi += 1) {
            const cnt = fvc[fi]!;
            if (cnt >= 3 && cursor + cnt <= fvi.length) {
              for (let k = 1; k < cnt - 1; k += 1) {
                cornerSlots.push(cursor, cursor + k, cursor + k + 1);
              }
            }
            cursor += Math.max(0, cnt);
          }
        }

        const rawCornerTotal = fvi.length;
        const triCornerCount = cornerSlots
          ? cornerSlots.length
          : fvi.length - (fvi.length % 3);
        if (triCornerCount < 3) continue;

        // Pre-scan local extrema so LOD_PROXY pins outer boundary & ground-contact vertices exactly
        let meshRawMinY = Infinity;
        let meshRawMaxY = -Infinity;
        if (dropCollapsedTris) {
          for (let p = 0; p + 2 < pts.length; p += 3) {
            const py = toYUpVec([pts[p]!, pts[p + 1]!, pts[p + 2]!], totalVertexScale)[1] - localPivotOffset[1];
            if (py < meshRawMinY) meshRawMinY = py;
            if (py > meshRawMaxY) meshRawMaxY = py;
          }
        }

        const isFaceVaryingNormals = nrms.length >= rawCornerTotal * 3;
        const isVertexNormals = !isFaceVaryingNormals && nrms.length === pts.length;

        const isFaceVaryingUvs = uvsRaw.length >= rawCornerTotal * 2;
        const isVertexUvs = !isFaceVaryingUvs && uvsRaw.length * 3 === pts.length * 2;
        const hasUvs = isFaceVaryingUvs || isVertexUvs;

        const isFaceVaryingCols = colsRaw.length >= rawCornerTotal * 3;
        const isVertexCols = !isFaceVaryingCols && colsRaw.length === pts.length;
        const isConstCol = colsRaw.length === 3;
        const hasCols = isFaceVaryingCols || isVertexCols || isConstCol;

        const uniqueMap = new Map<string, number>();
        const outPos: number[] = [];
        const outNorm: number[] = [];
        const outUv: number[] = [];
        const outCol: number[] = [];
        const rawTriIndices: number[] = [];

        let minX = Infinity;
        let minY = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let maxZ = -Infinity;

        for (let t = 0; t < triCornerCount; t += 1) {
          const c = cornerSlots ? cornerSlots[t]! : t;
          const vIdx = fvi[c]!;
          const pBase = vIdx * 3;
          if (pBase + 2 >= pts.length) continue;

          const posRaw = toYUpVec(
            [pts[pBase]!, pts[pBase + 1]!, pts[pBase + 2]!],
            totalVertexScale,
          );
          const posY: [number, number, number] = [
            posRaw[0] - localPivotOffset[0],
            posRaw[1] - localPivotOffset[1],
            posRaw[2] - localPivotOffset[2],
          ];

          let normY: [number, number, number] = [0, 1, 0];
          if (isFaceVaryingNormals) {
            const nBase = c * 3;
            normY = toYUpVec([nrms[nBase]!, nrms[nBase + 1]!, nrms[nBase + 2]!], 1);
          } else if (isVertexNormals) {
            normY = toYUpVec([nrms[pBase]!, nrms[pBase + 1]!, nrms[pBase + 2]!], 1);
          }
          const nLen = Math.hypot(normY[0], normY[1], normY[2]) || 1;
          const nx = normY[0] / nLen;
          const ny = normY[1] / nLen;
          const nz = normY[2] / nLen;

          let uCoord = 0;
          let vCoord = 0;
          if (isFaceVaryingUvs) {
            uCoord = uvsRaw[c * 2] ?? 0;
            vCoord = 1 - (uvsRaw[c * 2 + 1] ?? 0);
          } else if (isVertexUvs) {
            uCoord = uvsRaw[vIdx * 2] ?? 0;
            vCoord = 1 - (uvsRaw[vIdx * 2 + 1] ?? 0);
          }

          let cr = 1;
          let cg = 1;
          let cb = 1;
          if (isFaceVaryingCols) {
            cr = Math.max(0, Math.min(1, colsRaw[c * 3] ?? 1));
            cg = Math.max(0, Math.min(1, colsRaw[c * 3 + 1] ?? 1));
            cb = Math.max(0, Math.min(1, colsRaw[c * 3 + 2] ?? 1));
          } else if (isVertexCols) {
            cr = Math.max(0, Math.min(1, colsRaw[pBase] ?? 1));
            cg = Math.max(0, Math.min(1, colsRaw[pBase + 1] ?? 1));
            cb = Math.max(0, Math.min(1, colsRaw[pBase + 2] ?? 1));
          } else if (isConstCol) {
            cr = Math.max(0, Math.min(1, colsRaw[0]!));
            cg = Math.max(0, Math.min(1, colsRaw[1]!));
            cb = Math.max(0, Math.min(1, colsRaw[2]!));
          }

          const isPinnedY =
            dropCollapsedTris &&
            (Math.abs(posY[1] - meshRawMinY) < 1e-4 || Math.abs(posY[1] - meshRawMaxY) < 1e-4);
          const qScale = isPinnedY ? 10000 : posQuant;
          const weldKey = `${Math.round(posY[0] * qScale)},${Math.round(posY[1] * qScale)},${Math.round(posY[2] * qScale)}|${Math.round(nx * normQuant)},${Math.round(ny * normQuant)},${Math.round(nz * normQuant)}${hasCols ? `|${Math.round(cr * 32)},${Math.round(cg * 32)},${Math.round(cb * 32)}` : ""}`;
          let wIdx = uniqueMap.get(weldKey);
          if (wIdx === undefined) {
            wIdx = outPos.length / 3;
            uniqueMap.set(weldKey, wIdx);
            outPos.push(posY[0], posY[1], posY[2]);
            outNorm.push(nx, ny, nz);
            if (hasUvs) outUv.push(uCoord, vCoord);
            if (hasCols) outCol.push(cr, cg, cb);

            if (posY[0] < minX) minX = posY[0];
            if (posY[1] < minY) minY = posY[1];
            if (posY[2] < minZ) minZ = posY[2];
            if (posY[0] > maxX) maxX = posY[0];
            if (posY[1] > maxY) maxY = posY[1];
            if (posY[2] > maxZ) maxZ = posY[2];
          }
          rawTriIndices.push(wIdx);
        }

        let outIdx: number[] = rawTriIndices;
        if (dropCollapsedTris && rawTriIndices.length >= 3) {
          const filtered: number[] = [];
          for (let ti = 0; ti + 2 < rawTriIndices.length; ti += 3) {
            const i0 = rawTriIndices[ti]!;
            const i1 = rawTriIndices[ti + 1]!;
            const i2 = rawTriIndices[ti + 2]!;
            if (i0 !== i1 && i1 !== i2 && i0 !== i2) {
              filtered.push(i0, i1, i2);
            }
          }
          outIdx = filtered.length >= 3 ? filtered : rawTriIndices.slice(0, 3);
        }

        if (outIdx.length < 3 || outPos.length < 9) continue;
        totalTriangles += Math.floor(outIdx.length / 3);

        const vCount = outPos.length / 3;
        const posArr = new Float32Array(outPos);
        const normArr = new Float32Array(outNorm);
        const idxArr = vCount <= 65535 ? new Uint16Array(outIdx) : new Uint32Array(outIdx);

        const posView = appendBinChunk(
          new Uint8Array(posArr.buffer, posArr.byteOffset, posArr.byteLength),
          34962,
        );
        const normView = appendBinChunk(
          new Uint8Array(normArr.buffer, normArr.byteOffset, normArr.byteLength),
          34962,
        );
        const idxView = appendBinChunk(
          new Uint8Array(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength),
          34963,
        );

        const posAcc = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: posView,
          componentType: 5126,
          count: vCount,
          type: "VEC3",
          min: [minX, minY, minZ],
          max: [maxX, maxY, maxZ],
        });

        const normAcc = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: normView,
          componentType: 5126,
          count: vCount,
          type: "VEC3",
        });

        const attrsObj: Record<string, number> = {
          POSITION: posAcc,
          NORMAL: normAcc,
        };

        if (hasUvs && outUv.length === vCount * 2) {
          const uvArr = new Float32Array(outUv);
          const uvView = appendBinChunk(
            new Uint8Array(uvArr.buffer, uvArr.byteOffset, uvArr.byteLength),
            34962,
          );
          const uvAcc = gltfAccessors.length;
          gltfAccessors.push({
            bufferView: uvView,
            componentType: 5126,
            count: vCount,
            type: "VEC2",
          });
          attrsObj.TEXCOORD_0 = uvAcc;
        }

        if (hasCols && outCol.length === vCount * 3) {
          const colArr = new Float32Array(outCol);
          const colView = appendBinChunk(
            new Uint8Array(colArr.buffer, colArr.byteOffset, colArr.byteLength),
            34962,
          );
          const colAcc = gltfAccessors.length;
          gltfAccessors.push({
            bufferView: colView,
            componentType: 5126,
            count: vCount,
            type: "VEC3",
          });
          attrsObj.COLOR_0 = colAcc;
        }

        const idxAcc = gltfAccessors.length;
        gltfAccessors.push({
          bufferView: idxView,
          componentType: idxArr instanceof Uint16Array ? 5123 : 5125,
          count: idxArr.length,
          type: "SCALAR",
        });

        primitives.push({
          attributes: attrsObj,
          indices: idxAcc,
          material: getMaterialIndex(mesh.materialPath),
          mode: 4,
        });
      }

      if (primitives.length === 0) return undefined;
      const meshIdx = gltfMeshes.length;
      gltfMeshes.push({ primitives });
      return meshIdx;
    };

    const visitedLinks = new Set<string>();

    const emitLinkNode = (linkPath: string, parentPath: string | null): number => {
      visitedLinks.add(linkPath);
      const link = linkByPath.get(linkPath)!;
      const worldMat = scaledWorldMatByPath.get(linkPath) ?? mat4Identity();
      const localMat = parentPath
        ? mat4Multiply(mat4InvertRigid(scaledWorldMatByPath.get(parentPath) ?? mat4Identity()), worldMat)
        : worldMat;

      const { pos, quatXyzw } = mat4ToPosQuatXyzw(localMat);
      const nodeObj: Record<string, unknown> = { name: link.name };
      partNamesSet.add(link.name);

      if (Math.hypot(pos[0], pos[1], pos[2]) > 1e-6) {
        nodeObj.translation = [
          Number(pos[0].toFixed(5)),
          Number(pos[1].toFixed(5)),
          Number(pos[2].toFixed(5)),
        ];
      }
      if (
        Math.hypot(quatXyzw[0], quatXyzw[1], quatXyzw[2]) > 1e-6 ||
        Math.abs(quatXyzw[3] - 1) > 1e-6
      ) {
        nodeObj.rotation = [
          Number(quatXyzw[0].toFixed(6)),
          Number(quatXyzw[1].toFixed(6)),
          Number(quatXyzw[2].toFixed(6)),
          Number(quatXyzw[3].toFixed(6)),
        ];
      }

      const subPartChildIndices: number[] = [];
      if (link.meshes.length <= 1) {
        const meshIdx = compileMeshPrimitives(link.meshes);
        if (meshIdx !== undefined) {
          nodeObj.mesh = meshIdx;
        }
      } else {
        // Group >24 repeated foliage/rib sub-meshes by prefix so part trees stay ergonomic (<=24 sub-parts)
        const buckets = new Map<string, ParsedUsdaMesh[]>();
        const usePrefixGrouping = link.meshes.length > 24;
        for (const m of link.meshes) {
          const rawPartName = usePrefixGrouping
            ? m.name.replace(/[_-]?\d+$/, "") || m.name
            : m.name;
          const safeKey = rawPartName === link.name ? `${rawPartName}_part` : rawPartName;
          const arr = buckets.get(safeKey) ?? [];
          arr.push(m);
          buckets.set(safeKey, arr);
        }

        for (const [partName, partMeshes] of buckets) {
          const centroid = measureMeshesCentroidYUp(partMeshes);
          const subMeshIdx = compileMeshPrimitives(partMeshes, centroid);
          if (subMeshIdx === undefined) continue;
          partNamesSet.add(partName);

          const cdx = worldMat[12]! + centroid[0];
          const cdy = worldMat[13]! + centroid[1] - centerWorldY;
          const cdz = worldMat[14]! + centroid[2];
          const cDist = Math.hypot(cdx, cdy, cdz);
          const partExplodeVec: [number, number, number] =
            cDist > 0.025
              ? [
                  Number(((cdx / cDist) * 0.22).toFixed(4)),
                  Number(((cdy / cDist) * 0.22).toFixed(4)),
                  Number(((cdz / cDist) * 0.22).toFixed(4)),
                ]
              : [0, 0.12, 0];

          const subNode: Record<string, unknown> = {
            name: partName,
            mesh: subMeshIdx,
            extras: {
              castShadow: true,
              receiveShadow: true,
              s3d_part: partName,
              explodeVec: partExplodeVec,
            },
          };
          if (Math.hypot(centroid[0], centroid[1], centroid[2]) > 1e-6) {
            subNode.translation = [
              Number(centroid[0].toFixed(5)),
              Number(centroid[1].toFixed(5)),
              Number(centroid[2].toFixed(5)),
            ];
          }
          const subIdx = gltfNodes.length;
          gltfNodes.push(subNode);
          subPartChildIndices.push(subIdx);
        }
      }

      const wx = worldMat[12]!;
      const wy = worldMat[13]! - centerWorldY;
      const wz = worldMat[14]!;
      const wDist = Math.hypot(wx, wy, wz);
      const explodeVec: [number, number, number] =
        wDist > 0.03
          ? [
              Number(((wx / wDist) * 0.24).toFixed(4)),
              Number(((wy / wDist) * 0.24).toFixed(4)),
              Number(((wz / wDist) * 0.24).toFixed(4)),
            ]
          : [0, 0.14, 0];

      const extras: Record<string, unknown> = {
        castShadow: true,
        receiveShadow: true,
        explodeVec,
      };

      const attachedJoint = jointByChildPath.get(linkPath);
      if (attachedJoint) {
        const tokenVecUsd: [number, number, number] =
          attachedJoint.axisToken === "Y"
            ? [0, 1, 0]
            : attachedJoint.axisToken === "Z"
              ? [0, 0, 1]
              : [1, 0, 0];
        const axisChildUsd = rotateVecByQuatWxyz(tokenVecUsd, attachedJoint.localRot1WxyzUsd);
        const axisYUp = toYUpVec(axisChildUsd, 1);
        const aLen = Math.hypot(axisYUp[0], axisYUp[1], axisYUp[2]) || 1;
        const cleanAxis: [number, number, number] = [
          Number((axisYUp[0] / aLen).toFixed(5)),
          Number((axisYUp[1] / aLen).toFixed(5)),
          Number((axisYUp[2] / aLen).toFixed(5)),
        ];

        let minLimit: number;
        let maxLimit: number;
        if (attachedJoint.kind === "revolute") {
          minLimit = Number.isFinite(attachedJoint.lowerLimitRaw)
            ? (attachedJoint.lowerLimitRaw * Math.PI) / 180
            : -Math.PI * 2;
          maxLimit = Number.isFinite(attachedJoint.upperLimitRaw)
            ? (attachedJoint.upperLimitRaw * Math.PI) / 180
            : Math.PI * 2;
        } else {
          minLimit = Number.isFinite(attachedJoint.lowerLimitRaw)
            ? attachedJoint.lowerLimitRaw * normScale
            : -1.0;
          maxLimit = Number.isFinite(attachedJoint.upperLimitRaw)
            ? attachedJoint.upperLimitRaw * normScale
            : 1.0;
        }
        if (minLimit > maxLimit) {
          const tmp = minLimit;
          minLimit = maxLimit;
          maxLimit = tmp;
        }

        const jointInfo: ConvertedSand3dJointInfo = {
          id: attachedJoint.name,
          type: attachedJoint.kind,
          axis: cleanAxis,
          min: Number(minLimit.toFixed(5)),
          max: Number(maxLimit.toFixed(5)),
          ...(attachedJoint.mimicJointName ? { mimicJoint: attachedJoint.mimicJointName } : {}),
          ...(attachedJoint.mimicCoef1 !== undefined ? { mimicRatio: attachedJoint.mimicCoef1 } : {}),
        };
        convertedJoints.push(jointInfo);

        extras.s3d_joint = {
          id: jointInfo.id,
          type: jointInfo.type,
          axis: jointInfo.axis,
          min: jointInfo.min,
          max: jointInfo.max,
          initial: Math.max(jointInfo.min, Math.min(jointInfo.max, 0)),
          ...(jointInfo.mimicJoint ? { mimicJoint: jointInfo.mimicJoint } : {}),
          ...(jointInfo.mimicRatio !== undefined ? { mimicRatio: jointInfo.mimicRatio } : {}),
        };
      } else {
        extras.s3d_part = link.name;
      }

      nodeObj.extras = extras;

      const myNodeIdx = gltfNodes.length;
      gltfNodes.push(nodeObj);

      const childPaths = childrenByParentPath.get(linkPath) ?? [];
      const childIndices: number[] = [...subPartChildIndices];
      for (const cp of childPaths) {
        if (!visitedLinks.has(cp)) {
          childIndices.push(emitLinkNode(cp, linkPath));
        }
      }
      if (childIndices.length > 0) {
        nodeObj.children = childIndices;
      }

      return myNodeIdx;
    };

    const sceneRootIndices: number[] = [];
    for (const rp of rootLinkPaths) {
      if (!visitedLinks.has(rp)) {
        sceneRootIndices.push(emitLinkNode(rp, null));
      }
    }
    for (const link of links) {
      if (!visitedLinks.has(link.path)) {
        sceneRootIndices.push(emitLinkNode(link.path, null));
      }
    }

    // Emit up to 2 capped practical UsdLux lights as lightweight metadata nodes (`extras.s3d_light`)
    for (let li = 0; li < cappedLights.length; li += 1) {
      const l = cappedLights[li]!;
      const ly = toYUpVec(l.translateUsd, metersPerUnit);
      const lPos: [number, number, number] = [
        Number((ly[0] * normScale + shiftX).toFixed(5)),
        Number((ly[1] * normScale + shiftY).toFixed(5)),
        Number((ly[2] * normScale + shiftZ).toFixed(5)),
      ];
      const clampedIntensity = Number(
        Math.max(0.35, Math.min(2.2, Math.log10(1 + Math.max(0, l.intensityRaw)) * 0.85)).toFixed(3),
      );
      const lightNodeIdx = gltfNodes.length;
      gltfNodes.push({
        name: `light_${l.name || li}`,
        translation: lPos,
        extras: {
          s3d_light: {
            colorHex: linearRgbToHex(l.colorLinear),
            intensity: clampedIntensity,
            distance: Number(Math.max(1.2, majorDimM * 2.4).toFixed(3)),
          },
        },
      });
      sceneRootIndices.push(lightNodeIdx);
    }

    const padEnd = (4 - (binByteOffset % 4)) % 4;
    if (padEnd > 0) {
      binChunks.push(new Uint8Array(padEnd));
      binByteOffset += padEnd;
    }

    const binBuffer = new Uint8Array(binByteOffset);
    let writeCursor = 0;
    for (const c of binChunks) {
      binBuffer.set(c, writeCursor);
      writeCursor += c.byteLength;
    }

    const gltfDoc = {
      asset: {
        version: "2.0",
        generator: "Mehan Studio Sand3D USDA->GLB Cleanroom Compiler v2.0 (3-Level + PBR)",
        extras: {
          assetId,
          defaultPrim,
          sourceFormat: "sand3d-usda-1.0",
        },
      },
      scene: 0,
      scenes: [{ name: assetId, nodes: sceneRootIndices }],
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
    const totalLen = 12 + 8 + jsonChunkLen + 8 + binBuffer.byteLength;

    const glb = new Uint8Array(totalLen);
    const dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    dv.setUint32(12, jsonChunkLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    glb.set(jsonBytes, 20);
    for (let p = 0; p < jsonPad; p += 1) {
      glb[20 + jsonBytes.byteLength + p] = 0x20;
    }

    const binHeaderOffset = 20 + jsonChunkLen;
    dv.setUint32(binHeaderOffset, binBuffer.byteLength, true);
    dv.setUint32(binHeaderOffset + 4, 0x004e4942, true); // 'BIN\0'
    glb.set(binBuffer, binHeaderOffset + 8);

    return {
      glb,
      triangleCount: totalTriangles,
      materialCount: gltfMaterials.length,
      joints: convertedJoints,
      parts: [...partNamesSet],
      embeddedLightsCount: cappedLights.length,
    };
  };

  const needsCinemaCap = estimatedRawTriangles > maxCinemaTris;
  const cinemaPosQuant = needsCinemaCap
    ? Math.max(
        50 / majorDimM,
        Math.min(
          10000,
          Math.round((135 / majorDimM) * Math.sqrt(maxCinemaTris / Math.max(1, estimatedRawTriangles))),
        ),
      )
    : 10000;
  const cinemaNormQuant = needsCinemaCap ? 24 : 80;
  const cinemaEncoded = encodeGlbAtResolution(cinemaPosQuant, cinemaNormQuant, needsCinemaCap);

  let glbProxyBytes: Uint8Array | undefined;
  let proxyTriangleCount: number | undefined;
  if (options.generateLodProxy !== false && cinemaEncoded.triangleCount > 2500) {
    const proxyPosQuant = Math.max(
      10 / majorDimM,
      Math.round((26 / majorDimM) * Math.sqrt(1200 / Math.max(1, cinemaEncoded.triangleCount))),
    );
    const proxyEncoded = encodeGlbAtResolution(proxyPosQuant, 10, true);
    if (proxyEncoded.triangleCount > 0 && proxyEncoded.glb.byteLength < cinemaEncoded.glb.byteLength * 0.78) {
      glbProxyBytes = proxyEncoded.glb;
      proxyTriangleCount = proxyEncoded.triangleCount;
    }
  }

  return {
    assetId,
    defaultPrim,
    glbBytes: cinemaEncoded.glb,
    ...(glbProxyBytes ? { glbProxyBytes, proxyTriangleCount } : {}),
    dimensions,
    boundsMin,
    boundsMax,
    triangleCount: cinemaEncoded.triangleCount,
    materialCount: cinemaEncoded.materialCount,
    joints: cinemaEncoded.joints,
    parts: cinemaEncoded.parts,
    embeddedLightsCount: cinemaEncoded.embeddedLightsCount,
    sockets: {
      top_surface: { position: [0, dimensions[1], 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, dimensions[1] * 0.5, 0], rotationDeg: [0, 0, 0] },
    },
  };
}
