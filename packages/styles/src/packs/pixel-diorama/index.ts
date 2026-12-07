import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  resolveMoodPalette,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";

export const pixelDioramaStylePack = defineStylePack({
  manifest: {
    id: "pixel-diorama",
    titleEn: "Crisp Pixel-3D Diorama",
    titleId: "Diorama Piksel-3D Tajam",
    taglineEn: "Cutaway tabletop lighting, faceted low-poly shading, resolution-quantized pixel FX & Geist Mono HUD.",
    taglineId: "Cahaya diorama meja, shading low-poly tegas, kuantisasi piksel tajam & HUD Geist Mono.",
    captionFontFamily: "Geist Mono",
    params: [
      {
        key: "pixelSize",
        labelEn: "Pixel Grid Scale",
        labelId: "Skala Grid Piksel",
        type: "number",
        defaultValue: 4,
        min: 2,
        max: 8,
      },
    ],
  },
  buildLighting(mood, _timeOfDay01, quality) {
    const pal = resolveMoodPalette(mood);
    const root = new THREE.Group();
    root.name = "lighting-pixel-diorama";

    const ambient = new THREE.AmbientLight(pal.fill, 0.85);
    root.add(ambient);

    const key = new THREE.DirectionalLight(pal.key, pal.keyIntensity * 0.95);
    key.position.set(7.0, 9.5, 7.0);
    key.castShadow = true;
    const shadowSize = quality === "ultra" ? 1024 : 512;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.bias = -0.0006;
    root.add(key);

    const rim = new THREE.DirectionalLight(pal.rim, 1.15);
    rim.position.set(-6.0, 5.0, -5.0);
    root.add(rim);

    return {
      root,
      backgroundColor: pal.bg,
      fog: null,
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
    const roleColors: Record<typeof role, THREE.Color> = {
      metal: oklchToThreeColor(0.7, 0.05, 240),
      glass: oklchToThreeColor(0.85, 0.09, 215),
      liquid: oklchToThreeColor(0.75, 0.19, 145),
      wood: oklchToThreeColor(0.48, 0.11, 58),
      fabric: oklchToThreeColor(0.52, 0.14, 255),
      stone: oklchToThreeColor(0.5, 0.03, 250),
      paper: oklchToThreeColor(0.94, 0.03, 90),
      skin: oklchToThreeColor(0.76, 0.09, 55),
      emissive: oklchToThreeColor(0.86, 0.2, 85),
    };

    return new THREE.MeshStandardMaterial({
      color: tint ?? roleColors[role],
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
      emissive: role === "emissive" || role === "liquid" ? (tint ?? roleColors[role]) : new THREE.Color(0x000000),
      emissiveIntensity:
        role === "emissive" ? (options.emissiveIntensity ?? 1.4) : role === "liquid" ? 0.25 : 0,
    });
  },
  resolvePostConfig(_quality, params = {}) {
    const px = typeof params.pixelSize === "number" ? Math.max(2, Math.round(params.pixelSize)) : 4;
    return {
      kind: "pixel-quantize",
      intensity: 1.0,
      pixelSize: px,
      outlineStrength: 0.4,
      grainAmount: 0,
      vignetteAmount: 0.15,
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
