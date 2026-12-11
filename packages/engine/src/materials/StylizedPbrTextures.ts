import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

export type StylizedSurfaceKind =
  | "meadow_grass"
  | "gravel_ballast"
  | "wood_planks"
  | "roof_shingles"
  | "painted_steel"
  | "surface_mottle";

export interface StylizedPbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpScale: number;
  /** Mean linear value of `map`; a neutral multiply map divides the tint by it to keep exposure. */
  meanLinear?: number;
}

const cache = new Map<StylizedSurfaceKind, StylizedPbrTextureSet>();

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawWrappedRect(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const rx = x + ox;
      const ry = y + oy;
      if (rx + w < 0 || rx > size || ry + h < 0 || ry > size) continue;
      ctx.fillRect(rx, ry, w, h);
    }
  }
}

function drawWrappedCircle(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  r: number,
): void {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const cx = x + ox;
      const cy = y + oy;
      if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Generates crisp, tileable, mipmapped `512×512` procedural stylized PBR texture sets
 * (`map`, `bumpMap`, `roughnessMap`) tuned for SegmentZero-grade storybook readability:
 * painterly meadow grass, crushed railway gravel ballast, individual timber planks with seams & nails,
 * overlapping cabin roof shingles, and subtle brushed painted steel.
 */
export function getStylizedPbrTextures(kind: StylizedSurfaceKind): StylizedPbrTextureSet | null {
  if (typeof document === "undefined") return null;
  const cached = cache.get(kind);
  if (cached) return cached;

  const S = 512;
  const colCanvas = makeCanvas(S);
  const bmpCanvas = makeCanvas(S);
  const rghCanvas = makeCanvas(S);
  const cCtx = colCanvas.getContext("2d");
  const bCtx = bmpCanvas.getContext("2d");
  const rCtx = rghCanvas.getContext("2d");
  if (!cCtx || !bCtx || !rCtx) return null;

  let bumpScale = 0.035;

  if (kind === "meadow_grass") {
    const rng = mulberry32(0x11a2b3);
    bumpScale = 0.04;
    cCtx.fillStyle = "#5f9843";
    cCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#d8d8d8";
    rCtx.fillRect(0, 0, S, S);

    // Broad sunlit & mossy painterly patches
    const patchColors = ["#6da74a", "#53893b", "#77b051", "#4b7d37", "#84a94c", "#6c8c42"];
    for (let i = 0; i < 110; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 24 + rng() * 68;
      cCtx.globalAlpha = 0.24 + rng() * 0.22;
      cCtx.fillStyle = patchColors[i % patchColors.length]!;
      drawWrappedCircle(cCtx, S, x, y, r);

      bCtx.globalAlpha = 0.16;
      bCtx.fillStyle = i % 2 === 0 ? "#a4a4a4" : "#626262";
      drawWrappedCircle(bCtx, S, x, y, r * 0.85);
    }

    // Painterly directional grass tufts & clover strokes
    const strokeColors = ["#8ac25a", "#447331", "#9bd066", "#588b3d", "#b5d673"];
    for (let i = 0; i < 950; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      const w = 2 + rng() * 3.5;
      const h = 8 + rng() * 14;
      cCtx.globalAlpha = 0.35 + rng() * 0.4;
      cCtx.fillStyle = strokeColors[i % strokeColors.length]!;
      drawWrappedRect(cCtx, S, x, y, w, h);

      bCtx.globalAlpha = 0.32;
      bCtx.fillStyle = i % 3 === 0 ? "#cfcfcf" : "#5a5a5a";
      drawWrappedRect(bCtx, S, x, y, w, h);
    }

    // Subtle tiny sunlit wildflower & soil specks
    for (let i = 0; i < 55; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      cCtx.globalAlpha = 0.52;
      cCtx.fillStyle = i % 3 === 0 ? "#fef08a" : i % 3 === 1 ? "#f8fafc" : "#8b6d4c";
      drawWrappedCircle(cCtx, S, x, y, 2.2 + rng() * 2.4);
    }
    cCtx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
  } else if (kind === "gravel_ballast") {
    const rng = mulberry32(0x22c3d4);
    bumpScale = 0.065;
    cCtx.fillStyle = "#6c6762";
    cCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = "#484848";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#e0e0e0";
    rCtx.fillRect(0, 0, S, S);

    // Crushed railway ballast stones in multi-tone granite & warm pebble palette
    const stoneColors = [
      "#8d8781",
      "#78736e",
      "#9d968e",
      "#615d58",
      "#a89e92",
      "#55514d",
      "#b5aba0",
      "#827970",
    ];
    for (let i = 0; i < 1200; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      const rx = 4 + rng() * 9.5;
      const ry = 3 + rng() * 7.5;
      const col = stoneColors[i % stoneColors.length]!;
      const bright = 115 + Math.floor(rng() * 125);

      // Dark stone shadow rim
      cCtx.globalAlpha = 0.6;
      cCtx.fillStyle = "#3a3633";
      drawWrappedRect(cCtx, S, x - rx * 0.55 + 1.5, y - ry * 0.55 + 1.5, rx * 1.1, ry * 1.1);

      cCtx.globalAlpha = 0.94;
      cCtx.fillStyle = col;
      drawWrappedRect(cCtx, S, x - rx * 0.5, y - ry * 0.5, rx, ry);

      bCtx.globalAlpha = 0.85;
      bCtx.fillStyle = `rgb(${bright},${bright},${bright})`;
      drawWrappedRect(bCtx, S, x - rx * 0.45, y - ry * 0.45, rx * 0.9, ry * 0.9);

      rCtx.globalAlpha = 0.65;
      const rv = 185 + Math.floor(rng() * 60);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      drawWrappedRect(rCtx, S, x - rx * 0.5, y - ry * 0.5, rx, ry);
    }
    cCtx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
    rCtx.globalAlpha = 1;
  } else if (kind === "wood_planks") {
    const rng = mulberry32(0x33d4e5);
    bumpScale = 0.048;
    const plankCount = 8;
    const plankH = S / plankCount;
    const plankTones = [
      "#a67449",
      "#94643c",
      "#b07e52",
      "#8c5e38",
      "#a06e44",
      "#996940",
      "#ad7a4d",
      "#8f613b",
    ];

    bCtx.fillStyle = "#b8b8b8";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#c4c4c4";
    rCtx.fillRect(0, 0, S, S);

    for (let p = 0; p < plankCount; p += 1) {
      const y0 = p * plankH;
      cCtx.fillStyle = plankTones[p % plankTones.length]!;
      cCtx.fillRect(0, y0, S, plankH);

      // Subtle warm highlight along top bevel of each plank
      cCtx.fillStyle = "rgba(255, 232, 200, 0.14)";
      cCtx.fillRect(0, y0 + 2, S, 5);

      // Longitudinal wood grain fibers
      for (let g = 0; g < 26; g += 1) {
        const gy = y0 + 4 + rng() * (plankH - 8);
        const gh = 1.2 + rng() * 2.8;
        cCtx.fillStyle = g % 2 === 0 ? "rgba(62, 36, 16, 0.22)" : "rgba(235, 198, 152, 0.16)";
        cCtx.fillRect(0, gy, S, gh);

        bCtx.fillStyle = g % 2 === 0 ? "rgba(85,85,85,0.28)" : "rgba(225,225,225,0.2)";
        bCtx.fillRect(0, gy, S, gh);
      }

      // Staggered vertical plank end-joint + paired iron nail heads
      const jointX = ((p * 173 + 64) % (S - 40)) + 20;
      cCtx.fillStyle = "#3f2614";
      cCtx.fillRect(jointX - 1.5, y0, 3, plankH);
      bCtx.fillStyle = "#262626";
      bCtx.fillRect(jointX - 2, y0, 4, plankH);

      // Nail heads near vertical seam
      for (const nx of [jointX - 10, jointX + 10]) {
        for (const ny of [y0 + plankH * 0.28, y0 + plankH * 0.72]) {
          cCtx.fillStyle = "#362b25";
          cCtx.beginPath();
          cCtx.arc(nx, ny, 3.2, 0, Math.PI * 2);
          cCtx.fill();
          bCtx.fillStyle = "#303030";
          bCtx.beginPath();
          bCtx.arc(nx, ny, 3.2, 0, Math.PI * 2);
          bCtx.fill();
        }
      }

      // Deep dark horizontal plank seam groove
      cCtx.fillStyle = "#3a2211";
      cCtx.fillRect(0, y0, S, 3.5);
      bCtx.fillStyle = "#181818";
      bCtx.fillRect(0, y0, S, 4);
      rCtx.fillStyle = "#f2f2f2";
      rCtx.fillRect(0, y0, S, 4);
    }
  } else if (kind === "roof_shingles") {
    const rng = mulberry32(0x44e5f6);
    bumpScale = 0.055;
    const rows = 10;
    const cols = 8;
    const rowH = S / rows;
    const colW = S / cols;
    const shinglePalette = ["#7c3d2d", "#8c4633", "#6d3528", "#964f39", "#74392a"];

    cCtx.fillStyle = "#4a221a";
    cCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = "#404040";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#d2d2d2";
    rCtx.fillRect(0, 0, S, S);

    for (let r = 0; r < rows; r += 1) {
      const y0 = r * rowH;
      const stagger = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c += 1) {
        const x0 = c * colW + stagger;
        cCtx.fillStyle = shinglePalette[(r * 5 + c + 10) % shinglePalette.length]!;
        cCtx.fillRect(x0 + 2, y0 + 2, colW - 4, rowH - 3);
        // Bottom lip shadow
        cCtx.fillStyle = "rgba(25, 10, 8, 0.36)";
        cCtx.fillRect(x0 + 2, y0 + rowH - 5, colW - 4, 4);

        const bv = 145 + Math.floor(rng() * 70);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x0 + 2, y0 + 2, colW - 4, rowH - 4);
      }
    }
  } else if (kind === "surface_mottle") {
    // Neutral (grey) multiply detail for surfaces no builder textured: soft patches at several
    // scales plus fine grain, so a snowfield, a studio sweep or an asphalt road reads as a
    // material instead of a flat fill. Grey keeps whatever colour the light plan gave it.
    const rng = mulberry32(0x66a1f9);
    bumpScale = 0.02;
    cCtx.fillStyle = "rgb(244,244,244)";
    cCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#e6e6e6";
    rCtx.fillRect(0, 0, S, S);
    const softBlob = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, v: number, a: number) => {
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx + r < 0 || cx - r > S || cy + r < 0 || cy - r > S) continue;
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          g.addColorStop(0, `rgba(${v},${v},${v},${a})`);
          g.addColorStop(1, `rgba(${v},${v},${v},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
      }
    };
    for (let i = 0; i < 150; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 26 + rng() * 96;
      const v = i % 2 === 0 ? 214 + Math.floor(rng() * 16) : 255;
      softBlob(cCtx, x, y, r, v, 0.5 + rng() * 0.4);
      softBlob(bCtx, x, y, r, i % 2 === 0 ? 96 : 168, 0.45);
      softBlob(rCtx, x, y, r, i % 3 === 0 ? 190 : 245, 0.35);
    }
    for (let i = 0; i < 2600; i += 1) {
      const x = rng() * S;
      const y = rng() * S;
      const v = rng() < 0.5 ? 206 + Math.floor(rng() * 24) : 255;
      cCtx.globalAlpha = 0.3 + rng() * 0.35;
      cCtx.fillStyle = `rgb(${v},${v},${v})`;
      drawWrappedCircle(cCtx, S, x, y, 0.7 + rng() * 1.8);
      bCtx.globalAlpha = 0.3;
      bCtx.fillStyle = v < 240 ? "#5c5c5c" : "#a8a8a8";
      drawWrappedCircle(bCtx, S, x, y, 0.8 + rng() * 1.6);
    }
    cCtx.globalAlpha = 1;
    bCtx.globalAlpha = 1;
  } else {
    // painted_steel: sleek satin brushed sheen + subtle rivet seam lines
    const rng = mulberry32(0x55f607);
    bumpScale = 0.018;
    cCtx.fillStyle = "#e8edf3";
    cCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = "#888888";
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = "#7c7c7c";
    rCtx.fillRect(0, 0, S, S);

    for (let i = 0; i < 320; i += 1) {
      const y = rng() * S;
      cCtx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(30,41,59,0.06)";
      cCtx.fillRect(0, y, S, 1.5);
      rCtx.fillStyle = i % 2 === 0 ? "rgba(155,155,155,0.22)" : "rgba(95,95,95,0.22)";
      rCtx.fillRect(0, y, S, 2);
    }
    // Panel seam & micro rivets
    cCtx.fillStyle = "rgba(15, 23, 42, 0.16)";
    cCtx.fillRect(0, S * 0.5, S, 2);
    cCtx.fillRect(S * 0.5, 0, 2, S);
    bCtx.fillStyle = "#525252";
    bCtx.fillRect(0, S * 0.5, S, 2);
    bCtx.fillRect(S * 0.5, 0, 2, S);
  }

  const bundle: StylizedPbrTextureSet = {
    map: finalizeTexture(colCanvas, true),
    bumpMap: finalizeTexture(bmpCanvas, false),
    roughnessMap: finalizeTexture(rghCanvas, false),
    bumpScale,
  };
  if (kind === "surface_mottle") {
    const px = cCtx.getImageData(0, 0, S, S).data;
    const tmp = new THREE.Color();
    let sum = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4 * 7) {
      sum += tmp.setRGB(px[i]! / 255, 0, 0, THREE.SRGBColorSpace).r;
      n += 1;
    }
    bundle.meanLinear = sum / n;
  }
  cache.set(kind, bundle);
  return bundle;
}

/**
 * Helper that clones texture UV tiling (`repeatX × repeatY`) without duplicating pixel buffers,
 * keeping GPU memory near zero while rendering razor-sharp world-scale detail.
 */
export function applyStylizedPbrToMaterial(
  mat: THREE.Material,
  kind: StylizedSurfaceKind,
  repeatX: number,
  repeatY: number,
  options?: { bumpMultiplier?: number; tintOverrideHex?: number; pool?: DisposablePool },
): void {
  const texSet = getStylizedPbrTextures(kind);
  if (!texSet) return;
  const std = mat as THREE.MeshStandardMaterial;
  if (!("map" in std)) return;

  const cloneWithRepeat = (src: THREE.CanvasTexture): THREE.CanvasTexture => {
    const t = src.clone();
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.needsUpdate = true;
    options?.pool?.track(t);
    return t;
  };

  std.map = cloneWithRepeat(texSet.map);
  std.bumpMap = cloneWithRepeat(texSet.bumpMap);
  std.bumpScale = texSet.bumpScale * (options?.bumpMultiplier ?? 1.0);
  std.roughnessMap = cloneWithRepeat(texSet.roughnessMap);
  // Keep vertex/base tint crisp (white multiply lets the painted albedo shine at true saturation!)
  std.color.setHex(options?.tintOverrideHex ?? 0xffffff);
  std.needsUpdate = true;
}

const SURFACE_DETAIL_TILE_M = 3.5;
/** Style-pack grain maps centre on sRGB 241 (linear about 0.88). */
const STYLE_GRAIN_MEAN_LINEAR = 0.879;
const SURFACE_DETAIL_SKIP = /water|ocean|sea|sky|dome|haze|cloud|glass|window|screen|neon|sign/i;

/**
 * World-scale detail on every large surface (grounds, sweeps, walls, roads: anything at least
 * 3 m by 2 m). A style pack's material grain is made once per role and lands stretched over the
 * mesh's UVs, so on an 80 m ground it blurs into a flat fill; here it is tiled every few metres.
 * Surfaces with no map at all get the neutral `surface_mottle`. Pictures (signs, wallpaper a
 * builder drew for one wall), transparent, emissive and shader materials are left alone.
 * Returns the materials changed.
 */
export function applySurfaceDetail(root: THREE.Object3D, pool?: DisposablePool): number {
  const set = getStylizedPbrTextures("surface_mottle");
  if (!set) return 0;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const spanByMat = new Map<THREE.MeshStandardMaterial, number>();
  const tileable = (t: THREE.Texture | null | undefined): boolean =>
    Boolean(t?.userData?.worldTileable) && t!.repeat.x === 1 && t!.repeat.y === 1;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || SURFACE_DETAIL_SKIP.test(mesh.name)) return;
    box.setFromObject(mesh);
    box.getSize(size);
    const dims = [size.x, size.y, size.z].sort((a, b) => b - a);
    if (dims[0]! < 3 || dims[1]! < 2) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      if (!("map" in std) || !std.color || std.transparent || std.opacity < 1) continue;
      if (std.map && !tileable(std.map)) continue;
      if (std.userData?.noSurfaceDetail || SURFACE_DETAIL_SKIP.test(std.name ?? "")) continue;
      if (((std as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0) continue;
      const e = std.emissive;
      if (e && Math.max(e.r, e.g, e.b) * (std.emissiveIntensity ?? 1) > 0.25) continue;
      spanByMat.set(std, Math.max(spanByMat.get(std) ?? 0, dims[0]!));
    }
  });
  for (const [std, span] of spanByMat) {
    const repeat = Math.min(28, Math.max(1, span / SURFACE_DETAIL_TILE_M));
    if (repeat <= 1.01 && std.map) continue;
    const clone = (src: THREE.Texture) => {
      const t = src.clone();
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.needsUpdate = true;
      pool?.track(t);
      return t;
    };
    // A style's grain varies about 1 % (made for props seen up close): across a ground or a
    // backdrop it reads flat. Large surfaces take the mottle instead (patches of about 8 %), with
    // the style's bump and roughness kept and tiled at the same scale.
    const styleMean = std.map ? STYLE_GRAIN_MEAN_LINEAR : 1;
    if (std.map) {
      if (tileable(std.bumpMap)) std.bumpMap = clone(std.bumpMap!);
      if (tileable(std.roughnessMap)) std.roughnessMap = clone(std.roughnessMap!);
    } else if ("bumpMap" in std && !std.bumpMap && !std.normalMap) {
      std.bumpMap = clone(set.bumpMap);
      std.bumpScale = set.bumpScale;
    }
    std.map = clone(set.map);
    // Keep the surface's average brightness (the light plan's exposure holds).
    if (set.meanLinear && set.meanLinear > 0.5) std.color.multiplyScalar(styleMean / set.meanLinear);
    std.needsUpdate = true;
  }
  return spanByMat.size;
}
