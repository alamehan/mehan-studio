import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  resolveMoodPalette,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";

function createSteppedInkGradientTexture(): THREE.DataTexture {
  // 4-step warm painted cel ramp
  const data = new Uint8Array([
    58, 52, 62, 255,
    118, 110, 118, 255,
    196, 188, 184, 255,
    252, 246, 236, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const SHARED_INK_RAMP = createSteppedInkGradientTexture();

export const inkStorybookStylePack = defineStylePack({
  manifest: {
    id: "ink-storybook",
    titleEn: "Ink & Painted Storybook",
    titleId: "Buku Cerita Tinta & Lukis",
    taglineEn: "Stepped gouache shading, dynamic Sobel ink outlines, warm parchment haze & Fraunces captions.",
    taglineId: "Shading cat gouache bertingkat, garis tinta dinamis, kabut kertas hangat & teks Fraunces.",
    captionFontFamily: "Fraunces",
    params: [
      {
        key: "outlineStrength",
        labelEn: "Ink Line Weight",
        labelId: "Ketebalan Garis Tinta",
        type: "number",
        defaultValue: 0.85,
        min: 0.2,
        max: 1.5,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality) {
    const pal = resolveMoodPalette(mood);
    const warmBg = pal.bg.clone().lerp(new THREE.Color(0xf6efe2), mood === "daylight" ? 0.68 : 0.16);
    const root = new THREE.Group();
    root.name = "lighting-ink-storybook";

    const hemi = new THREE.HemisphereLight(new THREE.Color(0xfff7e6), new THREE.Color(0x3a2e2b), 1.05);
    root.add(hemi);

    const sun = new THREE.DirectionalLight(pal.key, pal.keyIntensity * 0.92);
    sun.position.set(5.5 + (timeOfDay01 - 0.35) * 4, 7.8, 5.2);
    sun.castShadow = true;
    const mapDim = quality === "ultra" ? 1536 : 1024;
    sun.shadow.mapSize.set(mapDim, mapDim);
    sun.shadow.bias = -0.0005;
    root.add(sun);

    return {
      root,
      backgroundColor: warmBg,
      fog: new THREE.FogExp2(warmBg.getHex(), pal.fogDensity * 1.15),
      dispose: () => {
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.dispose();
        hemi.dispose();
      },
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;

    if (role === "glass") {
      return new THREE.MeshToonMaterial({
        color: tint ?? oklchToThreeColor(0.86, 0.06, 210),
        gradientMap: SHARED_INK_RAMP,
        transparent: true,
        opacity: options.opacity ?? 0.48,
      });
    }
    if (role === "emissive" || role === "liquid") {
      const c = tint ?? oklchToThreeColor(0.76, 0.16, role === "liquid" ? 68 : 48);
      return new THREE.MeshToonMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: options.emissiveIntensity ?? (role === "emissive" ? 1.1 : 0.32),
        gradientMap: SHARED_INK_RAMP,
        transparent: role === "liquid",
        opacity: role === "liquid" ? (options.opacity ?? 0.88) : 1.0,
      });
    }

    const basePalette: Record<Exclude<typeof role, "glass" | "emissive" | "liquid">, THREE.Color> = {
      metal: oklchToThreeColor(0.64, 0.04, 235),
      wood: oklchToThreeColor(0.5, 0.09, 62),
      fabric: oklchToThreeColor(0.46, 0.08, 25),
      stone: oklchToThreeColor(0.56, 0.03, 75),
      paper: oklchToThreeColor(0.95, 0.03, 88),
      skin: oklchToThreeColor(0.78, 0.08, 56),
    };

    return new THREE.MeshToonMaterial({
      color: tint ?? basePalette[role],
      gradientMap: SHARED_INK_RAMP,
    });
  },
  resolvePostConfig(quality, params = {}) {
    const strength = typeof params.outlineStrength === "number" ? params.outlineStrength : 0.85;
    return {
      kind: "ink-outline-paint",
      intensity: quality === "ultra" ? 1.0 : 0.8,
      pixelSize: 1,
      outlineStrength: strength,
      grainAmount: 0.018,
      vignetteAmount: 0.22,
    };
  },
  captionTheme: {
    fontFamily: "Fraunces",
    pillBgCss: "rgba(251, 245, 234, 0.94)",
    pillBorderCss: "rgba(38, 27, 22, 0.72)",
    textCss: "#261b16",
    activeWordAccentCss: "#c2410c",
    borderRadiusPx: 10,
  },
});
