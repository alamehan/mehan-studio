import {
  type MaterialRole,
  type SceneDocumentV1,
  type StylePackManifest,
  StylePackManifestSchema,
} from "@mehan-studio/schema";
import * as THREE from "three";

export type StyleQualityTier = "draft" | "ultra";
export type LightMood = SceneDocumentV1["environment"]["lightMood"];

export interface StyleMaterialOptions {
  tintHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
}

export interface LightingRigResult {
  root: THREE.Group;
  backgroundColor: THREE.Color;
  backgroundTexture?: THREE.Texture;
  fog: THREE.Fog | THREE.FogExp2 | null;
  dispose(): void;
}

export interface PostPassConfig {
  kind:
    | "cinema-dof-grain"
    | "ink-outline-paint"
    | "pixel-quantize"
    | "whitebox-crisp"
    | "illustrated-2d-paper";
  intensity: number;
  pixelSize: number;
  outlineStrength: number;
  grainAmount: number;
  vignetteAmount: number;
}

export interface CaptionThemeConfig {
  fontFamily: "Bricolage Grotesque" | "Figtree" | "Fraunces" | "Geist Mono";
  pillBgCss: string;
  pillBorderCss: string;
  textCss: string;
  activeWordAccentCss: string;
  borderRadiusPx: number;
}

export interface StylePackDefinition {
  manifest: StylePackManifest;
  buildLighting(
    mood: LightMood,
    timeOfDay01: number,
    quality: StyleQualityTier,
    params?: Record<string, string | number | boolean>,
  ): LightingRigResult;
  createMaterial(
    role: MaterialRole,
    options?: StyleMaterialOptions,
    params?: Record<string, string | number | boolean>,
  ): THREE.Material;
  resolvePostConfig(
    quality: StyleQualityTier,
    params?: Record<string, string | number | boolean>,
  ): PostPassConfig;
  captionTheme: CaptionThemeConfig;
}

/**
 * Converts perceptual OKLCH (`L` in `0..1`, `C` in `0..0.4`, `hDeg` in `0..360`) into a Three.js linear `Color`.
 */
export function oklchToThreeColor(L: number, C: number, hDeg: number): THREE.Color {
  const rad = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = Math.max(0, Math.min(1, +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s));
  const g = Math.max(0, Math.min(1, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s));
  const bl = Math.max(0, Math.min(1, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s));

  const color = new THREE.Color();
  color.setRGB(r, g, bl, THREE.LinearSRGBColorSpace);
  return color;
}

export function resolveMoodPalette(mood: LightMood): {
  bg: THREE.Color;
  key: THREE.Color;
  fill: THREE.Color;
  rim: THREE.Color;
  keyIntensity: number;
  fogDensity: number;
} {
  switch (mood) {
    case "golden_hour":
      return {
        bg: oklchToThreeColor(0.44, 0.07, 58),
        key: oklchToThreeColor(0.94, 0.14, 72),
        fill: oklchToThreeColor(0.72, 0.07, 245),
        rim: oklchToThreeColor(0.96, 0.16, 62),
        keyIntensity: 3.1,
        fogDensity: 0.014,
      };
    case "overcast_storm":
      return {
        bg: oklchToThreeColor(0.38, 0.04, 242),
        key: oklchToThreeColor(0.88, 0.04, 238),
        fill: oklchToThreeColor(0.68, 0.05, 232),
        rim: oklchToThreeColor(0.92, 0.08, 215),
        keyIntensity: 2.5,
        fogDensity: 0.02,
      };
    case "dusk":
      return {
        bg: oklchToThreeColor(0.46, 0.09, 286),
        key: oklchToThreeColor(0.93, 0.14, 52),
        fill: oklchToThreeColor(0.74, 0.08, 268),
        rim: oklchToThreeColor(0.95, 0.15, 330),
        keyIntensity: 3.15,
        fogDensity: 0.014,
      };
    case "tense_lab":
      return {
        bg: oklchToThreeColor(0.5, 0.06, 232),
        key: oklchToThreeColor(0.97, 0.1, 74),
        fill: oklchToThreeColor(0.82, 0.07, 230),
        rim: oklchToThreeColor(0.96, 0.14, 205),
        keyIntensity: 3.68,
        fogDensity: 0.008,
      };
    case "practical_night":
      return {
        bg: oklchToThreeColor(0.38, 0.065, 248),
        key: oklchToThreeColor(0.94, 0.13, 68),
        fill: oklchToThreeColor(0.68, 0.07, 246),
        rim: oklchToThreeColor(0.92, 0.12, 220),
        keyIntensity: 3.1,
        fogDensity: 0.015,
      };
    case "foggy_blue":
      return {
        bg: oklchToThreeColor(0.42, 0.06, 232),
        key: oklchToThreeColor(0.92, 0.06, 220),
        fill: oklchToThreeColor(0.7, 0.06, 232),
        rim: oklchToThreeColor(0.96, 0.09, 205),
        keyIntensity: 2.6,
        fogDensity: 0.022,
      };
    case "ember":
      return {
        bg: oklchToThreeColor(0.32, 0.08, 36),
        key: oklchToThreeColor(0.93, 0.17, 50),
        fill: oklchToThreeColor(0.58, 0.08, 255),
        rim: oklchToThreeColor(0.96, 0.18, 62),
        keyIntensity: 3.2,
        fogDensity: 0.018,
      };
    case "studio_bright":
      return {
        bg: new THREE.Color(0xf4f6f9),
        key: new THREE.Color(0xffffff),
        fill: new THREE.Color(0xdbeafe),
        rim: new THREE.Color(0xffedd5),
        keyIntensity: 2.6,
        fogDensity: 0.004,
      };
    case "daylight":
    default:
      return {
        bg: oklchToThreeColor(0.72, 0.085, 238),
        key: oklchToThreeColor(0.97, 0.045, 84),
        fill: oklchToThreeColor(0.74, 0.07, 238),
        rim: oklchToThreeColor(0.95, 0.075, 74),
        keyIntensity: 2.18,
        fogDensity: 0.0045,
      };
  }
}

export function defineStylePack(definition: StylePackDefinition): StylePackDefinition {
  const validatedManifest = StylePackManifestSchema.parse(definition.manifest);
  return {
    ...definition,
    manifest: validatedManifest,
  };
}
