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

function disposeShadowLights(group: THREE.Group): void {
  group.traverse((obj) => {
    if ((obj as THREE.Light).isLight) {
      const l = obj as THREE.DirectionalLight;
      if (l.shadow?.map) {
        l.shadow.map.dispose();
        l.shadow.map = null;
      }
      l.dispose?.();
    }
  });
}

/**
 * Micro-roughness plus albedo detail. The detail is three octaves of value noise at 0.6, 0.22
 * and 0.08 m, in the mesh's own metric space (it stays on a moving costume instead of swimming),
 * each octave fading out before it shrinks under a few pixels so distant surfaces never shimmer.
 * `detailAmp` is the albedo swing (0.1 is about 4 % standard deviation): enough that a wall, a
 * ground or a sweater filling the frame reads as a material, not a flat fill.
 */
function attachCinemaMicroRoughness(
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  scale = 18.0,
  detailAmp = 0.1,
): void {
  // Smooth continuous multi-axis micro-roughness (replaces legacy quantized `floor()` voxel blocks)
  mat.customProgramCacheKey = () => `ms-cinema-micro-v4-detail-${scale}-${detailAmp}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vMsWorldPos;\nvarying vec3 vMsLocalPos;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvMsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n" +
          "vMsLocalPos = transformed * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vMsWorldPos;
varying vec3 vMsLocalPos;
float msHash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float msNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(msHash3(i), msHash3(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(msHash3(i + vec3(0.0, 1.0, 0.0)), msHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(msHash3(i + vec3(0.0, 0.0, 1.0)), msHash3(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(msHash3(i + vec3(0.0, 1.0, 1.0)), msHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float msAlbedoDetail(vec3 p) {
  // Metres per pixel; an octave is full at 9 px per wavelength and gone at 3 px.
  float fw = max(length(fwidth(p)), 1e-5);
  float d = (msNoise3(p / 0.6) - 0.5) * clamp(0.6 / (fw * 6.0) - 0.5, 0.0, 1.0);
  d += (msNoise3(p / 0.22 + 17.0) - 0.5) * 0.7 * clamp(0.22 / (fw * 6.0) - 0.5, 0.0, 1.0);
  d += (msNoise3(p / 0.08 + 41.0) - 0.5) * 0.45 * clamp(0.08 / (fw * 6.0) - 0.5, 0.0, 1.0);
  return d;
}
float msSmoothMicro(vec3 p) {
  float a = sin(p.x * 1.7 + sin(p.z * 1.3)) * cos(p.y * 1.9 + cos(p.x * 1.1));
  float b = sin(p.z * 3.1 - p.x * 2.3) * cos(p.y * 2.7 + p.z * 1.7);
  return (a * 0.65 + b * 0.35) * 0.5;
}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
diffuseColor.rgb *= 1.0 + ${(detailAmp * 2).toFixed(3)} * msAlbedoDetail(vMsLocalPos);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float msMicro = msSmoothMicro(vMsWorldPos * ${(scale * 0.45).toFixed(2)}) * 0.032;
roughnessFactor = clamp(roughnessFactor + msMicro, 0.08, 0.94);`,
      );
  };
}

export const cinema3dStylePack = defineStylePack({
  manifest: {
    id: "cinema-3d",
    titleEn: "Tactical 3D Cinema",
    titleId: "Sinema 3D Taktis",
    taglineEn:
      "Tactile 3-octave surface grain, 4-stop atmospheric sky, warm/cool 3-point rim lighting & filmic Bokeh.",
    taglineId:
      "Tekstur permukaan 3-oktaf, langit atmosferik 4-lapis, cahaya rim hangat/dingin & Bokeh sinematik.",
    captionFontFamily: "Bricolage Grotesque",
    params: [
      {
        key: "grainAmount",
        labelEn: "Film Grain",
        labelId: "Butir Film",
        type: "number",
        defaultValue: 0.022,
        min: 0,
        max: 0.08,
      },
      {
        key: "rimBoost",
        labelEn: "Rim Light Boost",
        labelId: "Penguat Cahaya Rim",
        type: "number",
        defaultValue: 1.15,
        min: 0.3,
        max: 2.0,
      },
      {
        key: "outlineStrength",
        labelEn: "Stylized Ink Outline",
        labelId: "Garis Tepi Tinta",
        type: "number",
        defaultValue: 0.46,
        min: 0.0,
        max: 1.2,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality, params = {}) {
    const pal = resolveMoodPalette(mood);
    const sky = getSkyBackdropTexture(mood, timeOfDay01, "cinema");
    const rimBoost = typeof params.rimBoost === "number" ? params.rimBoost : 1.15;
    const root = new THREE.Group();
    root.name = "lighting-cinema-3d";

    const isDaylight = mood === "daylight";
    // Motivated cool sky zenith + warm floor bounce (`template_3d.html:145` parity)
    const hemi = new THREE.HemisphereLight(
      pal.fill,
      new THREE.Color(0x6b5545),
      isDaylight ? 1.06 : 1.52,
    );
    root.add(hemi);

    const azimuth = (timeOfDay01 - 0.35) * Math.PI * 0.85;
    const key = new THREE.DirectionalLight(pal.key, pal.keyIntensity);
    key.position.set(Math.cos(azimuth) * 5.8, 7.6, Math.sin(azimuth) * 4.6 + 4.4);
    key.castShadow = true;
    const shadowSize = quality === "ultra" ? 2048 : 1024;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 34;
    key.shadow.camera.left = -8.5;
    key.shadow.camera.right = 8.5;
    key.shadow.camera.top = 8.5;
    key.shadow.camera.bottom = -8.5;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 4.5;
    root.add(key);

    // Crisp colored Rim Backlight carving character & prop silhouettes out of the background
    const rim = new THREE.DirectionalLight(pal.rim, (isDaylight ? 1.38 : 2.25) * rimBoost);
    rim.position.set(-5.4, 4.9, -5.6);
    root.add(rim);

    // Opposite-side cool fill light so shadowed faces retain clear eye & expression detail
    const fill = new THREE.DirectionalLight(pal.fill, isDaylight ? 0.86 : 1.25);
    fill.position.set(-4.2, 3.0, 5.4);
    root.add(fill);

    // Warm overhead practical pool light anchoring indoor / dusk center stage without blowing out bright daylight heads
    const practical = new THREE.PointLight(0xffd699, isDaylight ? 0.42 : 2.2, 11.0, 1.45);
    practical.position.set(0.45, 2.35, 1.2);
    root.add(practical);

    const fogColorHex = isDaylight
      ? oklchToThreeColor(0.74, 0.08, 238).getHex()
      : sky.horizonColor.getHex();

    return {
      root,
      backgroundColor: isDaylight ? oklchToThreeColor(0.72, 0.085, 238) : sky.horizonColor,
      backgroundTexture: sky.texture,
      fog: new THREE.FogExp2(fogColorHex, pal.fogDensity),
      dispose: () => disposeShadowLights(root),
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
    const surf = getProceduralSurfaceMaps(role, "realistic");

    switch (role) {
      case "metal": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.72, 0.03, 240),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughnessMap: surf.roughnessMap,
          metalness: 0.82,
          roughness: 0.28,
          flatShading: Boolean(options.flatShading),
        });
        attachCinemaMicroRoughness(mat, 24.0, 0.06);
        return mat;
      }
      case "glass": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.9, 0.04, 215),
          metalness: 0.0,
          roughness: 0.07,
          transmission: 0.74,
          transparent: true,
          opacity: options.opacity ?? 0.44,
          ior: 1.48,
          clearcoat: 1.0,
        });
      }
      case "liquid": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.74, 0.17, 65),
          emissive: tint ?? oklchToThreeColor(0.48, 0.14, 58),
          emissiveIntensity: options.emissiveIntensity ?? 0.32,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughness: 0.14,
          metalness: 0.05,
          transparent: true,
          opacity: options.opacity ?? 0.88,
          clearcoat: 0.88,
        });
      }
      case "wood": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.48, 0.085, 58),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughnessMap: surf.roughnessMap,
          roughness: 0.66,
          metalness: 0.04,
        });
        attachCinemaMicroRoughness(mat, 14.0, 0.12);
        return mat;
      }
      case "fabric": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.42, 0.055, 250),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughnessMap: surf.roughnessMap,
          roughness: 0.82,
          metalness: 0.02,
        });
        attachCinemaMicroRoughness(mat, 30.0, 0.1);
        return mat;
      }
      case "stone": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.68, 0.035, 80),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughnessMap: surf.roughnessMap,
          roughness: 0.76,
          metalness: 0.04,
        });
        attachCinemaMicroRoughness(mat, 10.0, 0.14);
        return mat;
      }
      case "paper": {
        return new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.94, 0.022, 85),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughnessMap: surf.roughnessMap,
          roughness: 0.86,
          metalness: 0.0,
        });
      }
      case "skin": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.77, 0.082, 54),
          map: surf.albedoMap,
          bumpMap: surf.bumpMap,
          bumpScale: surf.bumpScale,
          roughness: 0.52,
          metalness: 0.0,
          sheen: 0.28,
          clearcoat: 0.08,
        });
      }
      case "emissive": {
        const c = tint ?? oklchToThreeColor(0.84, 0.18, 52);
        return new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: options.emissiveIntensity ?? 1.85,
          roughness: 0.24,
        });
      }
    }
  },
  resolvePostConfig(quality, params = {}) {
    const grain = typeof params.grainAmount === "number" ? params.grainAmount : 0.014;
    const outline =
      typeof params.outlineStrength === "number" ? params.outlineStrength : 0.46;
    return {
      kind: "cinema-dof-grain",
      intensity: quality === "ultra" ? 1.0 : 0.72,
      pixelSize: 1,
      outlineStrength: outline,
      grainAmount: grain,
      vignetteAmount: 0.22,
    };
  },
  captionTheme: {
    fontFamily: "Bricolage Grotesque",
    pillBgCss: "rgba(15, 23, 42, 0.88)",
    pillBorderCss: "rgba(255, 255, 255, 0.18)",
    textCss: "#f8fafc",
    activeWordAccentCss: "#fbbf24",
    borderRadiusPx: 14,
  },
});
