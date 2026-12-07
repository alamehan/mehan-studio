import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  resolveMoodPalette,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";

function createSteppedInkGradientTexture(): THREE.DataTexture {
  // 5-step luminous editorial gouache cel ramp (never muddy dark!)
  const data = new Uint8Array([
    108, 96, 94, 255,
    158, 146, 138, 255,
    206, 196, 184, 255,
    238, 230, 216, 255,
    255, 251, 242, 255,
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
    // Editorial Storybook palette: always warm sunlit vellum / parchment atmosphere (Mr Omi / Ricks Clips)
    const parchmentBase =
      mood === "practical_night" || mood === "dusk"
        ? new THREE.Color(0xd9ccb8)
        : mood === "tense_lab"
          ? new THREE.Color(0xe6dbc8)
          : new THREE.Color(0xf5ecdc);
    const root = new THREE.Group();
    root.name = "lighting-ink-storybook";

    const hemi = new THREE.HemisphereLight(new THREE.Color(0xfffaf0), new THREE.Color(0x8c7662), 1.45);
    root.add(hemi);

    const sun = new THREE.DirectionalLight(new THREE.Color(0xfff4dc), 2.35);
    sun.position.set(5.5 + (timeOfDay01 - 0.35) * 4, 8.2, 5.8);
    sun.castShadow = true;
    const mapDim = quality === "ultra" ? 1536 : 1024;
    sun.shadow.mapSize.set(mapDim, mapDim);
    sun.shadow.bias = -0.0005;
    root.add(sun);

    const warmFill = new THREE.DirectionalLight(new THREE.Color(0xfde6c4), 0.9);
    warmFill.position.set(-4.5, 3.6, 4.2);
    root.add(warmFill);

    return {
      root,
      backgroundColor: parchmentBase,
      fog: new THREE.FogExp2(parchmentBase.getHex(), 0.012),
      dispose: () => {
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.dispose();
        warmFill.dispose();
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
      metal: oklchToThreeColor(0.72, 0.05, 232),
      wood: oklchToThreeColor(0.62, 0.11, 64),
      fabric: oklchToThreeColor(0.62, 0.12, 34),
      stone: oklchToThreeColor(0.84, 0.04, 82),
      paper: oklchToThreeColor(0.96, 0.03, 88),
      skin: oklchToThreeColor(0.84, 0.09, 58),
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
