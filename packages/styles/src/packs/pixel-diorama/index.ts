import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  resolveMoodPalette,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";
import {
  getProceduralSurfaceMaps,
  getSkyBackdropTexture,
} from "../../textures/ProceduralSurfaceMaps.js";

export const pixelDioramaStylePack = defineStylePack({
  manifest: {
    id: "pixel-diorama",
    titleEn: "Crisp Pixel-3D Diorama",
    titleId: "Diorama Piksel-3D Tajam",
    taglineEn:
      "HD-2D tabletop lighting, tactile faceted materials, tilt-shift miniature focus & Geist Mono HUD.",
    taglineId:
      "Cahaya diorama meja HD-2D, material low-poly bertekstur, fokus miniatur & HUD Geist Mono.",
    captionFontFamily: "Geist Mono",
    params: [
      {
        key: "pixelSize",
        labelEn: "Pixel Grid Scale",
        labelId: "Skala Grid Piksel",
        type: "number",
        defaultValue: 3,
        min: 2,
        max: 8,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality) {
    const pal = resolveMoodPalette(mood);
    const sky = getSkyBackdropTexture(mood, timeOfDay01, "diorama");
    const root = new THREE.Group();
    root.name = "lighting-pixel-diorama";

    const ambient = new THREE.HemisphereLight(0xe0f2fe, 0x4b3b36, 1.42);
    root.add(ambient);

    const key = new THREE.DirectionalLight(0xfff4d6, pal.keyIntensity * 1.15);
    key.position.set(6.5, 9.8, 7.2);
    key.castShadow = true;
    const shadowSize = quality === "ultra" ? 1536 : 768;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.bias = -0.0005;
    key.shadow.radius = 2.5;
    root.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.75);
    rim.position.set(-6.0, 5.2, -5.0);
    root.add(rim);

    return {
      root,
      backgroundColor: sky.horizonColor,
      backgroundTexture: sky.texture,
      fog: new THREE.FogExp2(sky.horizonColor.getHex(), 0.014),
      dispose: () => {
        if (key.shadow.map) {
          key.shadow.map.dispose();
          key.shadow.map = null;
        }
        key.dispose();
        rim.dispose();
        ambient.dispose();
      },
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
    const surf = getProceduralSurfaceMaps(role, "realistic");
    const roleColors: Record<typeof role, THREE.Color> = {
      metal: oklchToThreeColor(0.72, 0.05, 240),
      glass: oklchToThreeColor(0.86, 0.09, 215),
      liquid: oklchToThreeColor(0.76, 0.19, 145),
      wood: oklchToThreeColor(0.52, 0.11, 58),
      fabric: oklchToThreeColor(0.55, 0.14, 255),
      stone: oklchToThreeColor(0.56, 0.035, 250),
      paper: oklchToThreeColor(0.95, 0.03, 90),
      skin: oklchToThreeColor(0.78, 0.09, 55),
      emissive: oklchToThreeColor(0.88, 0.2, 85),
    };

    const isTranslucent = role === "glass" || role === "liquid" || role === "emissive";
    return new THREE.MeshStandardMaterial({
      color: tint ?? roleColors[role],
      ...(isTranslucent ? {} : { map: surf.albedoMap, roughnessMap: surf.roughnessMap }),
      roughness: role === "metal" || role === "glass" ? 0.32 : 0.72,
      metalness: role === "metal" ? 0.65 : 0.05,
      flatShading: true,
      transparent: role === "glass" || role === "liquid",
      opacity:
        role === "glass"
          ? (options.opacity ?? 0.52)
          : role === "liquid"
            ? (options.opacity ?? 0.88)
            : 1.0,
      emissive:
        role === "emissive" || role === "liquid"
          ? (tint ?? roleColors[role])
          : new THREE.Color(0x000000),
      emissiveIntensity:
        role === "emissive" ? (options.emissiveIntensity ?? 1.4) : role === "liquid" ? 0.25 : 0,
    });
  },
  resolvePostConfig(_quality, params = {}) {
    const px = typeof params.pixelSize === "number" ? Math.max(2, Math.round(params.pixelSize)) : 3;
    return {
      kind: "pixel-quantize",
      intensity: 1.0,
      pixelSize: px,
      outlineStrength: 0.45,
      grainAmount: 0,
      vignetteAmount: 0.18,
    };
  },
  captionTheme: {
    fontFamily: "Geist Mono",
    pillBgCss: "rgba(15, 23, 42, 0.94)",
    pillBorderCss: "#38bdf8",
    textCss: "#f8fafc",
    activeWordAccentCss: "#4ade80",
    borderRadiusPx: 4,
  },
});
