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
  fog: THREE.Fog | THREE.FogExp2 | null;
  dispose(): void;
}

export interface PostPassConfig {
  kind: "cinema-dof-grain" | "ink-outline-paint" | "pixel-quantize" | "whitebox-crisp";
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
        bg: oklchToThreeColor(0.28, 0.05, 55),
        key: oklchToThreeColor(0.88, 0.14, 70),
        fill: oklchToThreeColor(0.55, 0.08, 250),
        rim: oklchToThreeColor(0.92, 0.16, 60),
        keyIntensity: 2.8,
        fogDensity: 0.018,
      };
    case "overcast_storm":
      return {
        bg: oklchToThreeColor(0.22, 0.03, 245),
        key: oklchToThreeColor(0.76, 0.04, 240),
        fill: oklchToThreeColor(0.48, 0.04, 235),
        rim: oklchToThreeColor(0.82, 0.07, 220),
        keyIntensity: 1.9,
        fogDensity: 0.03,
      };
    case "dusk":
      return {
        bg: oklchToThreeColor(0.18, 0.06, 285),
        key: oklchToThreeColor(0.78, 0.14, 35),
        fill: oklchToThreeColor(0.45, 0.09, 275),
        rim: oklchToThreeColor(0.84, 0.15, 320),
        keyIntensity: 2.2,
        fogDensity: 0.022,
      };
    case "tense_lab":
      return {
        bg: oklchToThreeColor(0.24, 0.04, 235),
        key: oklchToThreeColor(0.92, 0.06, 195),
        fill: oklchToThreeColor(0.62, 0.06, 240),
        rim: oklchToThreeColor(0.92, 0.15, 72),
        keyIntensity: 2.9,
        fogDensity: 0.014,
      };
    case "practical_night":
      return {
        bg: oklchToThreeColor(0.12, 0.03, 255),
        key: oklchToThreeColor(0.82, 0.13, 68),
        fill: oklchToThreeColor(0.32, 0.06, 255),
        rim: oklchToThreeColor(0.76, 0.11, 235),
        keyIntensity: 2.3,
        fogDensity: 0.028,
      };
    case "foggy_blue":
      return {
        bg: oklchToThreeColor(0.24, 0.05, 235),
        key: oklchToThreeColor(0.82, 0.06, 225),
        fill: oklchToThreeColor(0.52, 0.06, 235),
        rim: oklchToThreeColor(0.9, 0.08, 210),
        keyIntensity: 2.0,
        fogDensity: 0.035,
      };
    case "ember":
      return {
        bg: oklchToThreeColor(0.16, 0.06, 30),
        key: oklchToThreeColor(0.85, 0.18, 42),
        fill: oklchToThreeColor(0.36, 0.07, 260),
        rim: oklchToThreeColor(0.92, 0.19, 55),
        keyIntensity: 2.9,
        fogDensity: 0.026,
      };
    case "studio_bright":
      return {
        bg: new THREE.Color(0xf4f6f9),
        key: new THREE.Color(0xffffff),
        fill: new THREE.Color(0xdbeafe),
        rim: new THREE.Color(0xffedd5),
        keyIntensity: 2.5,
        fogDensity: 0.004,
      };
    case "daylight":
    default:
      return {
        bg: oklchToThreeColor(0.78, 0.04, 235),
        key: oklchToThreeColor(0.97, 0.03, 85),
        fill: oklchToThreeColor(0.72, 0.05, 240),
        rim: oklchToThreeColor(0.94, 0.05, 75),
        keyIntensity: 2.7,
        fogDensity: 0.009,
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
