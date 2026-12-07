import * as THREE from "three";
import { defineStylePack, type StyleMaterialOptions } from "../../defineStylePack.js";
import {
  getProceduralSurfaceMaps,
  getSkyBackdropTexture,
} from "../../textures/ProceduralSurfaceMaps.js";

export const whiteboxLabStylePack = defineStylePack({
  manifest: {
    id: "whitebox-lab",
    titleEn: "Architectural Crash-Test Whitebox",
    titleId: "Whitebox Arsitektural Uji Tabrak",
    taglineEn:
      "Porcelain 10m/1m grid (#f4f6f9), International Orange (#ff4d00) accents, cyan glass & RAGE clearcoat.",
    taglineId:
      "Grid porselen 10m/1m (#f4f6f9), aksen Oranye Internasional (#ff4d00), kaca sian & clearcoat RAGE.",
    captionFontFamily: "Geist Mono",
    params: [
      {
        key: "accentOrange",
        labelEn: "Action Accent",
        labelId: "Aksen Aksi",
        type: "boolean",
        defaultValue: true,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality) {
    const sky = getSkyBackdropTexture(mood, timeOfDay01, "whitebox");
    const root = new THREE.Group();
    root.name = "lighting-whitebox-lab";

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    root.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.25);
    key.position.set(8.0, 12.0, 6.5);
    key.castShadow = true;
    const mapSize = quality === "ultra" ? 2048 : 1024;
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -12;
    key.shadow.bias = -0.0003;
    key.shadow.radius = 4.0;
    root.add(key);

    const coolRim = new THREE.DirectionalLight(0xbae6fd, 1.15);
    coolRim.position.set(-7.0, 6.0, -7.0);
    root.add(coolRim);

    return {
      root,
      backgroundColor: sky.horizonColor,
      backgroundTexture: sky.texture,
      fog: new THREE.Fog(sky.horizonColor.getHex(), 20, 64),
      dispose: () => {
        if (key.shadow.map) {
          key.shadow.map.dispose();
          key.shadow.map = null;
        }
        key.dispose();
        coolRim.dispose();
        hemi.dispose();
      },
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}, params = {}) {
    const useOrange = params.accentOrange !== false;
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
    const surf = getProceduralSurfaceMaps(role, "realistic");

    switch (role) {
      case "metal":
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? new THREE.Color(0x334155),
          map: surf.albedoMap,
          roughnessMap: surf.roughnessMap,
          metalness: 0.72,
          roughness: 0.24,
          clearcoat: 0.9,
          clearcoatRoughness: 0.12,
        });
      case "glass":
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? new THREE.Color(0x38bdf8),
          metalness: 0.0,
          roughness: 0.06,
          transparent: true,
          opacity: options.opacity ?? 0.36,
          clearcoat: 1.0,
        });
      case "liquid":
      case "emissive": {
        const accent = tint ?? new THREE.Color(useOrange ? 0xff4d00 : 0x2563eb);
        return new THREE.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: options.emissiveIntensity ?? (role === "emissive" ? 1.35 : 0.35),
          roughness: 0.2,
          transparent: role === "liquid",
          opacity: role === "liquid" ? (options.opacity ?? 0.88) : 1.0,
        });
      }
      case "fabric":
        return new THREE.MeshStandardMaterial({
          color: tint ?? new THREE.Color(useOrange ? 0xff4d00 : 0x1e293b),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale * 0.6,
          roughness: 0.62,
          metalness: 0.05,
        });
      case "skin":
        return new THREE.MeshStandardMaterial({
          color: tint ?? new THREE.Color(0xe2e8f0),
          map: surf.albedoMap,
          roughness: 0.48,
          metalness: 0.04,
        });
      case "wood":
      case "stone":
      case "paper":
      default:
        return new THREE.MeshStandardMaterial({
          color: tint ?? new THREE.Color(role === "stone" ? 0xe2e8f0 : 0xffffff),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale * 0.5,
          roughness: 0.72,
          metalness: 0.02,
        });
    }
  },
  resolvePostConfig(quality) {
    return {
      kind: "whitebox-crisp",
      intensity: quality === "ultra" ? 1.0 : 0.75,
      pixelSize: 1,
      outlineStrength: 0.15,
      grainAmount: 0.008,
      vignetteAmount: 0.12,
    };
  },
  captionTheme: {
    fontFamily: "Geist Mono",
    pillBgCss: "rgba(15, 23, 42, 0.92)",
    pillBorderCss: "#ff4d00",
    textCss: "#f8fafc",
    activeWordAccentCss: "#ff4d00",
    borderRadiusPx: 8,
  },
});
