import type { MaterialRole } from "@mehan-studio/schema";
import * as THREE from "three";
import { type LightMood, oklchToThreeColor } from "../defineStylePack.js";

export interface SurfaceMapBundle {
  albedoMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  bumpScale: number;
}

export interface SkyBackdropBundle {
  texture: THREE.DataTexture;
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
}

/**
 * Fast deterministic 32-bit Mulberry32 PRNG — 100% identical across Node CLI & Browser WebGL.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

const ROLE_SEED: Record<MaterialRole, number> = {
  wood: 0x1a77c1,
  fabric: 0x2b88d2,
  stone: 0x3c99e3,
  metal: 0x4daaf4,
  paper: 0x5ebb05,
  skin: 0x6fcc16,
  glass: 0x70dd27,
  liquid: 0x81ee38,
  emissive: 0x92ff49,
};

const surfaceMapCache = new Map<string, SurfaceMapBundle>();
const skyBackdropCache = new Map<string, SkyBackdropBundle>();
let hatchMapSingleton: THREE.DataTexture | null = null;

/**
 * Generates seamless toroidal 3-octave procedural surface textures (`albedoMap`, `bumpMap`, `roughnessMap`)
 * inspired by `animation_director`'s `paint()` (`cueTexture`: broad soft blotches + role-specific structural
 * grain + fine tactile speck) so zero surfaces ever render as flat CG plastic.
 *
 * Cached as immutable module singletons so hot StylePack swaps allocate `0` duplicate GPU textures.
 */
export function getProceduralSurfaceMaps(
  role: MaterialRole,
  variant: "realistic" | "illustrated" = "realistic",
): SurfaceMapBundle {
  const key = `${variant}:${role}`;
  const cached = surfaceMapCache.get(key);
  if (cached) return cached;

  const size = 256;
  const totalPx = size * size;
  const rng = createSeededRng(ROLE_SEED[role] ^ (variant === "illustrated" ? 0x9e3779b9 : 0));

  // Normalized float height/variation field centered around 0.0
  const field = new Float32Array(totalPx);
  const warmCool = new Float32Array(totalPx);

  // Octave 1: 64 overlapping soft radial blotches wrapped seamlessly across [0, size)
  const blotchCount = variant === "illustrated" ? 78 : 62;
  for (let b = 0; b < blotchCount; b += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const radius = 20 + rng() * 52;
    const invR = 1 / radius;
    const amp = (rng() - 0.48) * (variant === "illustrated" ? 0.24 : 0.18);
    const tempAmp = (rng() - 0.5) * 0.16;

    const minX = Math.floor(cx - radius);
    const maxX = Math.ceil(cx + radius);
    const minY = Math.floor(cy - radius);
    const maxY = Math.ceil(cy + radius);

    for (let py = minY; py <= maxY; py += 1) {
      const dy = (py - cy) * invR;
      const dy2 = dy * dy;
      if (dy2 >= 1) continue;
      const wy = ((py % size) + size) % size;
      const rowOffset = wy * size;

      for (let px = minX; px <= maxX; px += 1) {
        const dx = (px - cx) * invR;
        const d2 = dx * dx + dy2;
        if (d2 >= 1) continue;
        const falloff = (1 - d2) * (1 - d2);
        const wx = ((px % size) + size) % size;
        const idx = rowOffset + wx;
        field[idx] = (field[idx] ?? 0) + amp * falloff;
        warmCool[idx] = (warmCool[idx] ?? 0) + tempAmp * falloff;
      }
    }
  }

  // Octave 2: Role-specific directional & structural micro-craft (periodic over 2*PI*k)
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const baseF = field[idx] ?? 0;
      let detail = 0;

      switch (role) {
        case "wood": {
          // Organic timber rings + fine longitudinal fibers
          const wave = Math.sin(tau * (v * 11 + Math.sin(tau * u * 2) * 0.35 + baseF * 0.9));
          const fineFiber = Math.sin(tau * (v * 46 + u * 3)) * 0.32;
          detail = wave * 0.14 + fineFiber * 0.08;
          break;
        }
        case "fabric": {
          // Tailored linen / wool cross-weave
          const warp = Math.sin(tau * u * 44);
          const weft = Math.sin(tau * v * 44);
          detail = (warp * weft) * 0.11 + (warp + weft) * 0.035;
          break;
        }
        case "metal": {
          // Brushed satin anisotropic micro-streaks
          const streak =
            Math.sin(tau * (u * 3 + v * 58)) * 0.07 +
            Math.sin(tau * (v * 96 + baseF * 1.4)) * 0.05;
          detail = streak;
          break;
        }
        case "stone": {
          // Mineral strata + pitted masonry pores
          const strata = Math.sin(tau * (v * 7 + u * 4 + baseF * 1.6)) * 0.1;
          const pit = Math.cos(tau * u * 23) * Math.sin(tau * v * 29) * 0.08;
          detail = strata + pit;
          break;
        }
        case "paper": {
          // Cold-press watercolor cotton clouding
          const cotton =
            Math.sin(tau * u * 19) * Math.cos(tau * v * 17) * 0.065 +
            Math.sin(tau * (u + v) * 31) * 0.04;
          detail = cotton;
          break;
        }
        case "skin": {
          // Ultra-gentle organic subsurface softness (keeps faces clean & appealing)
          detail = Math.sin(tau * u * 12) * Math.cos(tau * v * 12) * 0.025;
          break;
        }
        default: {
          detail = Math.sin(tau * (u * 8 + v * 8)) * 0.03;
          break;
        }
      }

      field[idx] = baseF + detail;
    }
  }

  // Octave 3: 4,200 fine tactile grain specks
  const speckAmp = role === "skin" ? 0.035 : variant === "illustrated" ? 0.12 : 0.095;
  for (let s = 0; s < 4200; s += 1) {
    const idx = Math.floor(rng() * totalPx) % totalPx;
    field[idx] = (field[idx] ?? 0) + (rng() - 0.5) * 2 * speckAmp;
  }

  const albedoData = new Uint8Array(totalPx * 4);
  const bumpData = new Uint8Array(totalPx * 4);
  const roughData = new Uint8Array(totalPx * 4);

  const albedoContrast =
    role === "skin"
      ? 14
      : role === "paper"
        ? 22
        : variant === "illustrated"
          ? 36
          : 28;

  for (let i = 0; i < totalPx; i += 1) {
    const f = Math.max(-0.55, Math.min(0.55, field[i] ?? 0));
    const wc = Math.max(-0.35, Math.min(0.35, warmCool[i] ?? 0));

    // Centered near white (241) so multiplying with `material.color` preserves bright designer hues
    const baseLum = 241 + f * albedoContrast;
    const r = clampByte(baseLum + wc * 18);
    const g = clampByte(baseLum + wc * 4);
    const b = clampByte(baseLum - wc * 16);

    const o = i * 4;
    albedoData[o] = r;
    albedoData[o + 1] = g;
    albedoData[o + 2] = b;
    albedoData[o + 3] = 255;

    const hByte = clampByte(128 + f * 185);
    bumpData[o] = hByte;
    bumpData[o + 1] = hByte;
    bumpData[o + 2] = hByte;
    bumpData[o + 3] = 255;

    // Inverse correlation: slightly worn raised peaks are smoother, recessed pores rougher
    const rByte = clampByte(214 - f * 76);
    roughData[o] = rByte;
    roughData[o + 1] = rByte;
    roughData[o + 2] = rByte;
    roughData[o + 3] = 255;
  }

  const configureMap = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    // Material grain, not a picture: the engine may tile it at world scale on large surfaces.
    tex.userData.worldTileable = true;
    if (srgb) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const bumpScaleByRole: Record<MaterialRole, number> = {
    wood: 0.018,
    stone: 0.024,
    fabric: 0.014,
    paper: 0.011,
    metal: 0.007,
    skin: 0.003,
    glass: 0.002,
    liquid: 0.006,
    emissive: 0.004,
  };

  const bundle: SurfaceMapBundle = {
    albedoMap: configureMap(albedoData, true),
    bumpMap: configureMap(bumpData, false),
    roughnessMap: configureMap(roughData, false),
    bumpScale: bumpScaleByRole[role],
  };

  surfaceMapCache.set(key, bundle);
  return bundle;
}

/**
 * Tileable hand-drawn wobbly diagonal pen-hatching texture (`template_2d.html:202-222` parity)
 * sampled inside `illustrated-2d` shadow zones.
 */
export function getHandDrawnHatchTexture(): THREE.DataTexture {
  if (hatchMapSingleton) return hatchMapSingleton;

  const size = 256;
  const data = new Uint8Array(size * size * 4);
  data.fill(255); // White = no darkening until strokes are drawn

  const rng = createSeededRng(0x51a7c42d);

  const stampPixel = (x: number, y: number, darkness: number) => {
    const wx = ((Math.round(x) % size) + size) % size;
    const wy = ((Math.round(y) % size) + size) % size;
    const idx = (wy * size + wx) * 4;
    const next = clampByte((data[idx] ?? 255) - darkness);
    data[idx] = next;
    data[idx + 1] = clampByte(next + 3);
    data[idx + 2] = clampByte(next + 10); // Subtle cool indigo ink undertone
    data[idx + 3] = 255;
  };

  // Primary diagonal hatching lines (spacing ~8px) with organic hand tremor
  for (let lineOffset = -size; lineOffset < size * 2; lineOffset += 8) {
    const phase = rng() * Math.PI * 2;
    const darkness = 54 + rng() * 34;
    for (let step = 0; step < size; step += 1) {
      const wobble = Math.sin((step / size) * Math.PI * 4 + phase) * 1.6 + (rng() - 0.5) * 0.7;
      const px = lineOffset + step * 0.72 + wobble;
      const py = step;
      stampPixel(px, py, darkness);
      stampPixel(px + 1, py, darkness * 0.48);
    }
  }

  // Secondary lighter cross-hatch lines (spacing ~19px) for deep core shadows
  for (let lineOffset = 0; lineOffset < size * 2; lineOffset += 19) {
    const phase = rng() * Math.PI * 2;
    for (let step = 0; step < size; step += 1) {
      const wobble = Math.cos((step / size) * Math.PI * 2 + phase) * 1.4;
      const px = lineOffset - step * 0.52 + wobble;
      const py = step;
      stampPixel(px, py, 28);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  hatchMapSingleton = tex;
  return tex;
}

interface SkyStopSpec {
  zenith: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  nadir: THREE.Color;
  sunGlow: THREE.Color;
}

function resolveSkyStops(
  mood: LightMood,
  styleVariant: "cinema" | "storybook" | "illustrated" | "diorama" | "whitebox",
): SkyStopSpec {
  if (styleVariant === "whitebox") {
    return {
      zenith: new THREE.Color(0xe6ecf5),
      mid: new THREE.Color(0xf1f5f9),
      horizon: new THREE.Color(0xf8fafc),
      nadir: new THREE.Color(0xe2e8f0),
      sunGlow: new THREE.Color(0xffffff),
    };
  }

  if (styleVariant === "storybook") {
    const night = mood === "practical_night" || mood === "dusk";
    return {
      zenith: new THREE.Color(night ? 0xb9ab99 : 0xe4d5be),
      mid: new THREE.Color(night ? 0xd2c3ae : 0xf1e5d1),
      horizon: new THREE.Color(night ? 0xe6d7c1 : 0xfbf3e4),
      nadir: new THREE.Color(night ? 0xc4b5a2 : 0xeadbc4),
      sunGlow: new THREE.Color(0xfff7e6),
    };
  }

  switch (mood) {
    case "golden_hour":
      return {
        zenith: oklchToThreeColor(0.46, 0.09, 252),
        mid: oklchToThreeColor(0.64, 0.1, 32),
        horizon: oklchToThreeColor(0.82, 0.14, 66),
        nadir: oklchToThreeColor(0.5, 0.08, 52),
        sunGlow: oklchToThreeColor(0.96, 0.15, 78),
      };
    case "dusk":
      return {
        zenith: oklchToThreeColor(0.34, 0.09, 272),
        mid: oklchToThreeColor(0.49, 0.11, 308),
        horizon: oklchToThreeColor(0.7, 0.14, 46),
        nadir: oklchToThreeColor(0.36, 0.07, 268),
        sunGlow: oklchToThreeColor(0.9, 0.16, 58),
      };
    case "tense_lab":
      return {
        zenith: oklchToThreeColor(0.34, 0.06, 245),
        mid: oklchToThreeColor(0.46, 0.065, 236),
        horizon: oklchToThreeColor(0.6, 0.07, 224),
        nadir: oklchToThreeColor(0.32, 0.04, 244),
        sunGlow: oklchToThreeColor(0.86, 0.11, 74),
      };
    case "practical_night":
      return {
        zenith: oklchToThreeColor(0.28, 0.06, 256),
        mid: oklchToThreeColor(0.38, 0.07, 248),
        horizon: oklchToThreeColor(0.52, 0.08, 236),
        nadir: oklchToThreeColor(0.26, 0.05, 256),
        sunGlow: oklchToThreeColor(0.86, 0.13, 72),
      };
    case "ember":
      return {
        zenith: oklchToThreeColor(0.34, 0.08, 25),
        mid: oklchToThreeColor(0.52, 0.13, 40),
        horizon: oklchToThreeColor(0.74, 0.16, 58),
        nadir: oklchToThreeColor(0.34, 0.08, 32),
        sunGlow: oklchToThreeColor(0.94, 0.17, 70),
      };
    case "overcast_storm":
      return {
        zenith: oklchToThreeColor(0.44, 0.04, 244),
        mid: oklchToThreeColor(0.56, 0.04, 238),
        horizon: oklchToThreeColor(0.7, 0.045, 230),
        nadir: oklchToThreeColor(0.42, 0.035, 242),
        sunGlow: oklchToThreeColor(0.86, 0.05, 215),
      };
    case "foggy_blue":
      return {
        zenith: oklchToThreeColor(0.52, 0.065, 236),
        mid: oklchToThreeColor(0.66, 0.06, 228),
        horizon: oklchToThreeColor(0.8, 0.055, 218),
        nadir: oklchToThreeColor(0.5, 0.05, 234),
        sunGlow: oklchToThreeColor(0.94, 0.07, 205),
      };
    case "studio_bright":
      return {
        zenith: new THREE.Color(0xdbeafe),
        mid: new THREE.Color(0xeff6ff),
        horizon: new THREE.Color(0xf8fafc),
        nadir: new THREE.Color(0xe2e8f0),
        sunGlow: new THREE.Color(0xffffff),
      };
    case "daylight":
    default:
      return {
        zenith:
          styleVariant === "illustrated"
            ? oklchToThreeColor(0.66, 0.1, 236)
            : oklchToThreeColor(0.62, 0.095, 240),
        mid: oklchToThreeColor(0.78, 0.075, 228),
        horizon: oklchToThreeColor(0.91, 0.06, 84),
        nadir: oklchToThreeColor(0.68, 0.05, 232),
        sunGlow: oklchToThreeColor(0.98, 0.08, 82),
      };
  }
}

function linearToSrgbByte(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const srgb =
    clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(srgb * 255);
}

/**
 * Builds a cached 4-stop vertical + key-directional sky backdrop `DataTexture` (`cueLight` + `cueDepth`):
 * guarantees background sky gradient, horizon `Fog` color, and key light direction agree cohesively.
 */
export function getSkyBackdropTexture(
  mood: LightMood,
  timeOfDay01: number,
  styleVariant: "cinema" | "storybook" | "illustrated" | "diorama" | "whitebox" = "cinema",
): SkyBackdropBundle {
  const bucket = Math.round(Math.max(0, Math.min(1, timeOfDay01)) * 20);
  const key = `${styleVariant}:${mood}:${bucket}`;
  const cached = skyBackdropCache.get(key);
  if (cached) return cached;

  const stops = resolveSkyStops(mood, styleVariant);
  const w = 48;
  const h = 192;
  const data = new Uint8Array(w * h * 4);
  const sunU = 0.25 + (bucket / 20) * 0.55; // Key-side horizontal glow bias
  const cTmp = new THREE.Color();

  for (let y = 0; y < h; y += 1) {
    const v = y / (h - 1); // 0 = bottom nadir, 1 = top zenith
    for (let x = 0; x < w; x += 1) {
      const u = x / (w - 1);

      if (v >= 0.62) {
        const t = (v - 0.62) / 0.38;
        cTmp.copy(stops.mid).lerp(stops.zenith, Math.pow(t, 0.85));
      } else if (v >= 0.34) {
        const t = (v - 0.34) / 0.28;
        cTmp.copy(stops.horizon).lerp(stops.mid, t * t * (3 - 2 * t));
      } else {
        const t = v / 0.34;
        cTmp.copy(stops.nadir).lerp(stops.horizon, Math.pow(t, 0.75));
      }

      // Key-side warm horizon sun/skylight bloom (`cueLight` directional agreement)
      const dx = u - sunU;
      const dy = (v - 0.38) * 1.55;
      const glow = Math.exp(-(dx * dx * 5.5 + dy * dy * 7.5)) * 0.34;
      if (glow > 0.002) {
        cTmp.lerp(stops.sunGlow, glow);
      }

      const idx = (y * w + x) * 4;
      data[idx] = linearToSrgbByte(cTmp.r);
      data[idx + 1] = linearToSrgbByte(cTmp.g);
      data[idx + 2] = linearToSrgbByte(cTmp.b);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const bundle: SkyBackdropBundle = {
    texture: tex,
    horizonColor: stops.horizon.clone(),
    zenithColor: stops.zenith.clone(),
  };
  skyBackdropCache.set(key, bundle);
  return bundle;
}
