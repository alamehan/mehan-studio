import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";
import {
  getProceduralSurfaceMaps,
  getSkyBackdropTexture,
} from "../../textures/ProceduralSurfaceMaps.js";

function createSteppedInkGradientTexture(): THREE.DataTexture {
  // 5-step luminous editorial gouache cel ramp (warm sunlit parchment to velvety sepia shadow)
  const data = new Uint8Array([
    114, 100, 96, 255,
    164, 150, 140, 255,
    210, 200, 186, 255,
    240, 232, 218, 255,
    255, 251, 243, 255,
  ]);
  const tex = new THREE.DataTexture(data, 5, 1, THREE.RGBAFormat);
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
    taglineEn:
      "Hand-painted gouache surface blotches, dynamic Sobel ink lines, warm vellum sky & Fraunces captions.",
    taglineId:
      "Sapuan cat gouache berlapis, garis tinta dinamis, langit kertas hangat & teks Fraunces.",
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
    const sky = getSkyBackdropTexture(mood, timeOfDay01, "storybook");
    const root = new THREE.Group();
    root.name = "lighting-ink-storybook";

    const hemi = new THREE.HemisphereLight(new THREE.Color(0xfffaf0), new THREE.Color(0x967e67), 1.52);
    root.add(hemi);

    const sun = new THREE.DirectionalLight(new THREE.Color(0xfff4dc), 2.45);
    sun.position.set(5.5 + (timeOfDay01 - 0.35) * 4, 8.2, 5.8);
    sun.castShadow = true;
    const mapDim = quality === "ultra" ? 2048 : 1024;
    sun.shadow.mapSize.set(mapDim, mapDim);
    sun.shadow.camera.left = -8.5;
    sun.shadow.camera.right = 8.5;
    sun.shadow.camera.top = 8.5;
    sun.shadow.camera.bottom = -8.5;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4.0;
    root.add(sun);

    const warmFill = new THREE.DirectionalLight(new THREE.Color(0xfde6c4), 1.05);
    warmFill.position.set(-4.5, 3.8, 4.4);
    root.add(warmFill);

    const rim = new THREE.DirectionalLight(new THREE.Color(0xffedd5), 1.35);
    rim.position.set(-5.0, 4.6, -5.2);
    root.add(rim);

    return {
      root,
      backgroundColor: sky.horizonColor,
      backgroundTexture: sky.texture,
      fog: new THREE.FogExp2(sky.horizonColor.getHex(), 0.011),
      dispose: () => {
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.dispose();
        warmFill.dispose();
        rim.dispose();
        hemi.dispose();
      },
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
    const surf = getProceduralSurfaceMaps(role, "illustrated");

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
        emissiveIntensity: options.emissiveIntensity ?? (role === "emissive" ? 1.15 : 0.34),
        gradientMap: SHARED_INK_RAMP,
        transparent: role === "liquid",
        opacity: role === "liquid" ? (options.opacity ?? 0.88) : 1.0,
      });
    }

    const basePalette: Record<Exclude<typeof role, "glass" | "emissive" | "liquid">, THREE.Color> = {
      metal: oklchToThreeColor(0.74, 0.05, 232),
      wood: oklchToThreeColor(0.64, 0.11, 64),
      fabric: oklchToThreeColor(0.64, 0.12, 34),
      stone: oklchToThreeColor(0.85, 0.04, 82),
      paper: oklchToThreeColor(0.96, 0.03, 88),
      skin: oklchToThreeColor(0.85, 0.09, 58),
    };

    return new THREE.MeshToonMaterial({
      color: tint ?? basePalette[role],
      map: surf.albedoMap,
      bumpMap: surf.bumpMap,
      bumpScale: surf.bumpScale * 0.75,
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
