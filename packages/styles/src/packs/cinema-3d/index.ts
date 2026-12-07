import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  resolveMoodPalette,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";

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

function attachCinemaMicroRoughness(mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial, scale = 18.0): void {
  mat.customProgramCacheKey = () => `ms-cinema-micro-v1-${scale}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vMsWorldPos;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvMsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vMsWorldPos;
float msHash3(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float msMicro = (msHash3(floor(vMsWorldPos * ${scale.toFixed(1)})) - 0.5) * 0.08;
roughnessFactor = clamp(roughnessFactor + msMicro, 0.04, 0.98);`,
      );
  };
}

export const cinema3dStylePack = defineStylePack({
  manifest: {
    id: "cinema-3d",
    titleEn: "Tactical 3D Cinema",
    titleId: "Sinema 3D Taktis",
    taglineEn: "OKLCH micro-roughness shading, 3-point rim lighting, Bokeh focus-pulls & film grain.",
    taglineId: "Shading mikro-roughness OKLCH, cahaya rim 3-titik, fokus Bokeh & butir film.",
    captionFontFamily: "Bricolage Grotesque",
    params: [
      {
        key: "grainAmount",
        labelEn: "Film Grain",
        labelId: "Butir Film",
        type: "number",
        defaultValue: 0.025,
        min: 0,
        max: 0.08,
      },
      {
        key: "rimBoost",
        labelEn: "Rim Light Boost",
        labelId: "Penguat Cahaya Rim",
        type: "number",
        defaultValue: 1.0,
        min: 0.3,
        max: 2.0,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality, params = {}) {
    const pal = resolveMoodPalette(mood);
    const rimBoost = typeof params.rimBoost === "number" ? params.rimBoost : 1.0;
    const root = new THREE.Group();
    root.name = "lighting-cinema-3d";

    const hemi = new THREE.HemisphereLight(pal.fill, new THREE.Color(0x1e293b), 1.18);
    root.add(hemi);

    const azimuth = (timeOfDay01 - 0.35) * Math.PI * 0.9;
    const key = new THREE.DirectionalLight(pal.key, pal.keyIntensity);
    key.position.set(Math.cos(azimuth) * 6.2, 8.0, Math.sin(azimuth) * 5.2 + 3.8);
    key.castShadow = true;
    const shadowSize = quality === "ultra" ? 2048 : 1024;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 32;
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.0004;
    root.add(key);

    const rim = new THREE.DirectionalLight(pal.rim, 1.95 * rimBoost);
    rim.position.set(-5.2, 4.8, -5.8);
    root.add(rim);

    const fill = new THREE.DirectionalLight(pal.fill, 1.05);
    fill.position.set(-4.0, 2.8, 5.2);
    root.add(fill);

    // Subtle warm practical bounce near stage center so faces & props pop cleanly
    const practical = new THREE.PointLight(0xffcf8b, 1.8, 9.5, 1.6);
    practical.position.set(0.6, 2.1, 1.4);
    root.add(practical);

    return {
      root,
      backgroundColor: pal.bg,
      fog: new THREE.FogExp2(pal.bg.getHex(), pal.fogDensity),
      dispose: () => disposeShadowLights(root),
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;

    switch (role) {
      case "metal": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.68, 0.03, 240),
          metalness: 0.86,
          roughness: 0.24,
          flatShading: Boolean(options.flatShading),
        });
        attachCinemaMicroRoughness(mat, 24.0);
        return mat;
      }
      case "glass": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.88, 0.04, 215),
          metalness: 0.0,
          roughness: 0.08,
          transmission: 0.72,
          transparent: true,
          opacity: options.opacity ?? 0.42,
          ior: 1.48,
          clearcoat: 1.0,
        });
      }
      case "liquid": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.72, 0.17, 65),
          emissive: tint ?? oklchToThreeColor(0.45, 0.14, 58),
          emissiveIntensity: options.emissiveIntensity ?? 0.28,
          roughness: 0.14,
          metalness: 0.05,
          transparent: true,
          opacity: options.opacity ?? 0.86,
          clearcoat: 0.85,
        });
      }
      case "wood": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.42, 0.08, 56),
          roughness: 0.68,
          metalness: 0.04,
        });
        attachCinemaMicroRoughness(mat, 14.0);
        return mat;
      }
      case "fabric": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.36, 0.05, 250),
          roughness: 0.84,
          metalness: 0.02,
        });
        attachCinemaMicroRoughness(mat, 32.0);
        return mat;
      }
      case "stone": {
        const mat = new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.62, 0.035, 238),
          roughness: 0.76,
          metalness: 0.05,
        });
        attachCinemaMicroRoughness(mat, 10.0);
        return mat;
      }
      case "paper": {
        return new THREE.MeshStandardMaterial({
          color: tint ?? oklchToThreeColor(0.92, 0.02, 85),
          roughness: 0.88,
          metalness: 0.0,
        });
      }
      case "skin": {
        return new THREE.MeshPhysicalMaterial({
          color: tint ?? oklchToThreeColor(0.74, 0.08, 52),
          roughness: 0.56,
          metalness: 0.0,
          sheen: 0.25,
          clearcoat: 0.08,
        });
      }
      case "emissive": {
        const c = tint ?? oklchToThreeColor(0.82, 0.18, 50);
        return new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: options.emissiveIntensity ?? 1.8,
          roughness: 0.25,
        });
      }
    }
  },
  resolvePostConfig(quality, params = {}) {
    const grain = typeof params.grainAmount === "number" ? params.grainAmount : 0.025;
    return {
      kind: "cinema-dof-grain",
      intensity: quality === "ultra" ? 1.0 : 0.65,
      pixelSize: 1,
      outlineStrength: 0,
      grainAmount: grain,
      vignetteAmount: 0.28,
    };
  },
  captionTheme: {
    fontFamily: "Bricolage Grotesque",
    pillBgCss: "rgba(15, 23, 42, 0.86)",
    pillBorderCss: "rgba(255, 255, 255, 0.16)",
    textCss: "#f8fafc",
    activeWordAccentCss: "#fbbf24",
    borderRadiusPx: 14,
  },
});
