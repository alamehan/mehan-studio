import * as THREE from "three";
import {
  defineStylePack,
  oklchToThreeColor,
  type StyleMaterialOptions,
} from "../../defineStylePack.js";
import {
  getHandDrawnHatchTexture,
  getProceduralSurfaceMaps,
  getSkyBackdropTexture,
} from "../../textures/ProceduralSurfaceMaps.js";

function createTwoToneCardRamp(): THREE.DataTexture {
  // Crisp warm-sun / cool-indigo-shadow 4-band editorial card-cutout ramp (`template_2d.html` CardShade parity)
  const data = new Uint8Array([
    132, 140, 168, 255, // Cool shadow core
    176, 180, 198, 255, // Soft mid-shadow transition
    236, 232, 222, 255, // Warm sunlit midtone
    255, 250, 238, 255, // Crisp warm highlight
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const SHARED_CARD_RAMP = createTwoToneCardRamp();

/**
 * Injects `template_2d.html` diagonal hand-drawn pen hatching (`TEX.hatch`) strictly into shadow zones
 * in screen/world space so shadowed card planes display organic pen-and-wash cross-hatching!
 */
function attachShadowHatchShader(mat: THREE.MeshToonMaterial, hatchDensity = 1.0): void {
  const hatchTex = getHandDrawnHatchTexture();
  mat.customProgramCacheKey = () => `ms-illustrated-2d-hatch-v1-${hatchDensity.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMsHatchTex = { value: hatchTex };
    shader.uniforms.uMsHatchScale = { value: 3.4 * hatchDensity };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vMsIllustWorld;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvMsIllustWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uMsHatchTex;
uniform float uMsHatchScale;
varying vec3 vMsIllustWorld;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
float msIllustLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
float msShadowZone = 1.0 - smoothstep(0.24, 0.58, msIllustLum);
if (msShadowZone > 0.01) {
  vec2 msHatchUv = (vMsIllustWorld.xy + vMsIllustWorld.zy * 0.65) * uMsHatchScale;
  float msHatchInk = texture2D(uMsHatchTex, msHatchUv).r;
  vec3 msHatched = gl_FragColor.rgb * mix(1.0, msHatchInk, msShadowZone * 0.55);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, msHatched * vec3(0.95, 0.97, 1.04), msShadowZone * 0.72);
}`,
      );
  };
}

export const illustrated2dStylePack = defineStylePack({
  manifest: {
    id: "illustrated-2d",
    titleEn: "Multi-Plane Illustrated 2D",
    titleId: "Ilustrasi 2D Berlapis",
    taglineEn:
      "Editorial multi-plane paper cutouts, warm/cool CardShade, hand-drawn shadow hatching & optical depth blur.",
    taglineId:
      "Ilustrasi potongan kertas berlapis, bayangan arsir pena tangan, tekstur cat air & fokus optik.",
    captionFontFamily: "Bricolage Grotesque",
    params: [
      {
        key: "outlineStrength",
        labelEn: "Pen Contour Weight",
        labelId: "Garis Kontur Pena",
        type: "number",
        defaultValue: 0.78,
        min: 0.2,
        max: 1.4,
      },
      {
        key: "hatchDensity",
        labelEn: "Shadow Hatching",
        labelId: "Arsiran Bayangan",
        type: "number",
        defaultValue: 1.0,
        min: 0.4,
        max: 1.8,
      },
    ],
  },
  buildLighting(mood, timeOfDay01, quality) {
    const sky = getSkyBackdropTexture(mood, timeOfDay01, "illustrated");
    const root = new THREE.Group();
    root.name = "lighting-illustrated-2d";

    // Crisp warm sun + cool cerulean sky bounce (`template_2d.html` 2.5D card stage parity)
    const hemi = new THREE.HemisphereLight(new THREE.Color(0xf0f9ff), new THREE.Color(0x9a8470), 1.48);
    root.add(hemi);

    const sunAz = (timeOfDay01 - 0.32) * Math.PI * 0.8;
    const sun = new THREE.DirectionalLight(new THREE.Color(0xfff3d4), 2.55);
    sun.position.set(Math.cos(sunAz) * 6.4, 8.4, Math.sin(sunAz) * 4.2 + 5.2);
    sun.castShadow = true;
    const mapDim = quality === "ultra" ? 2048 : 1024;
    sun.shadow.mapSize.set(mapDim, mapDim);
    sun.shadow.camera.left = -8.5;
    sun.shadow.camera.right = 8.5;
    sun.shadow.camera.top = 8.5;
    sun.shadow.camera.bottom = -8.5;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4.2;
    root.add(sun);

    const coolFill = new THREE.DirectionalLight(new THREE.Color(0xdbeafe), 0.98);
    coolFill.position.set(-4.8, 3.6, 4.8);
    root.add(coolFill);

    const warmRim = new THREE.DirectionalLight(new THREE.Color(0xfde68a), 1.65);
    warmRim.position.set(-5.2, 4.8, -5.4);
    root.add(warmRim);

    return {
      root,
      backgroundColor: sky.horizonColor,
      backgroundTexture: sky.texture,
      fog: new THREE.FogExp2(sky.horizonColor.getHex(), 0.012),
      dispose: () => {
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.dispose();
        coolFill.dispose();
        warmRim.dispose();
        hemi.dispose();
      },
    };
  },
  createMaterial(role, options: StyleMaterialOptions = {}, params = {}) {
    const tint = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
    const surf = getProceduralSurfaceMaps(role, "illustrated");
    const hatchDensity = typeof params.hatchDensity === "number" ? params.hatchDensity : 1.0;

    if (role === "glass") {
      return new THREE.MeshToonMaterial({
        color: tint ?? oklchToThreeColor(0.88, 0.06, 215),
        gradientMap: SHARED_CARD_RAMP,
        transparent: true,
        opacity: options.opacity ?? 0.5,
      });
    }

    if (role === "emissive" || role === "liquid") {
      const c = tint ?? oklchToThreeColor(0.78, 0.17, role === "liquid" ? 215 : 62);
      return new THREE.MeshToonMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: options.emissiveIntensity ?? (role === "emissive" ? 1.25 : 0.28),
        map: surf.albedoMap,
        gradientMap: SHARED_CARD_RAMP,
        transparent: role === "liquid",
        opacity: role === "liquid" ? (options.opacity ?? 0.9) : 1.0,
      });
    }

    const cardPalette: Record<Exclude<typeof role, "glass" | "emissive" | "liquid">, THREE.Color> = {
      metal: oklchToThreeColor(0.74, 0.055, 238),
      wood: oklchToThreeColor(0.63, 0.12, 60),
      fabric: oklchToThreeColor(0.62, 0.14, 28),
      stone: oklchToThreeColor(0.8, 0.045, 235),
      paper: oklchToThreeColor(0.96, 0.028, 86),
      skin: oklchToThreeColor(0.84, 0.095, 56),
    };

    const mat = new THREE.MeshToonMaterial({
      color: tint ?? cardPalette[role],
      map: surf.albedoMap,
      gradientMap: SHARED_CARD_RAMP,
    });
    if (role !== "skin") {
      attachShadowHatchShader(mat, hatchDensity);
    }
    return mat;
  },
  resolvePostConfig(quality, params = {}) {
    const strength = typeof params.outlineStrength === "number" ? params.outlineStrength : 0.78;
    return {
      kind: "illustrated-2d-paper",
      intensity: quality === "ultra" ? 1.0 : 0.82,
      pixelSize: 1,
      outlineStrength: strength,
      grainAmount: 0.02,
      vignetteAmount: 0.2,
    };
  },
  captionTheme: {
    fontFamily: "Bricolage Grotesque",
    pillBgCss: "rgba(253, 248, 238, 0.95)",
    pillBorderCss: "rgba(30, 41, 59, 0.78)",
    textCss: "#1e293b",
    activeWordAccentCss: "#d97706",
    borderRadiusPx: 12,
  },
});
