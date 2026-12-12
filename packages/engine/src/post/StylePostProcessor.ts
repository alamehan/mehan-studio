import type { PostPassConfig } from "@mehan-studio/styles";
import * as THREE from "three";

/**
 * Post chain (one engine for Preview and Final):
 *
 *   scene ─► HDR target (MSAA on ultra, depth texture)
 *        └► [Final only] sub-frame accumulation (motion blur + supersampling)
 *   HDR ─► bloom mip chain (13-tap Karis prefilter, 13-tap downsamples, tent upsamples)
 *   HDR + bloom + depth ─► composite (DoF, AO, outline, AgX tone map, grade, vignette) ─► LDR target
 *   LDR ─► final (FXAA, film grain, HUD) ─► canvas
 */

const POST_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const SHARED_GLSL = /* glsl */ `
float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
float detHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

// ---------------------------------------------------------------------------------------------
// Bloom: physically-based-style mip chain (Jimenez, "Next Generation Post Processing in Call of
// Duty: Advanced Warfare", 2014). A round, energy-preserving glow at every size; no X pattern.
// ---------------------------------------------------------------------------------------------

const BLOOM_DOWN_SHADER = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcTexel;
uniform int uPrefilter;      // 1 = first pass from the HDR scene: Karis average + soft threshold
uniform float uThreshold;    // in exposed (display-referred) units
uniform float uKnee;
uniform float uPreGain;      // scene exposure, so the threshold follows the light plan
varying vec2 vUv;
${SHARED_GLSL}
vec3 S(vec2 o) { return texture2D(uSrc, vUv + o * uSrcTexel).rgb; }
float karis(vec3 c) { return 1.0 / (1.0 + luma(c * uPreGain)); }
void main() {
  vec3 a = S(vec2(-2.0, 2.0)), b = S(vec2(0.0, 2.0)), c = S(vec2(2.0, 2.0));
  vec3 d = S(vec2(-2.0, 0.0)), e = S(vec2(0.0, 0.0)), f = S(vec2(2.0, 0.0));
  vec3 g = S(vec2(-2.0, -2.0)), h = S(vec2(0.0, -2.0)), i = S(vec2(2.0, -2.0));
  vec3 j = S(vec2(-1.0, 1.0)), k = S(vec2(1.0, 1.0)), l = S(vec2(-1.0, -1.0)), m = S(vec2(1.0, -1.0));
  vec3 col;
  if (uPrefilter == 1) {
    // Karis average per 2x2 group kills single-pixel fireflies (specular sparkles, practicals).
    vec3 g0 = (j + k + l + m) * 0.25;
    vec3 g1 = (a + b + d + e) * 0.25;
    vec3 g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25;
    vec3 g4 = (e + f + h + i) * 0.25;
    float w0 = 0.5 * karis(g0), w1 = 0.125 * karis(g1), w2 = 0.125 * karis(g2);
    float w3 = 0.125 * karis(g3), w4 = 0.125 * karis(g4);
    col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / max(1e-5, w0 + w1 + w2 + w3 + w4);
    col *= uPreGain;
    float br = max(max(col.r, col.g), col.b);
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    col *= max(soft, br - uThreshold) / max(br, 1e-4);
  } else {
    col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const BLOOM_UP_SHADER = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcTexel;
varying vec2 vUv;
vec3 S(vec2 o) { return texture2D(uSrc, vUv + o * uSrcTexel).rgb; }
void main() {
  // 3x3 tent filter, added onto the next larger mip.
  vec3 s = S(vec2(-1.0, 1.0)) + S(vec2(0.0, 1.0)) * 2.0 + S(vec2(1.0, 1.0))
         + S(vec2(-1.0, 0.0)) * 2.0 + S(vec2(0.0, 0.0)) * 4.0 + S(vec2(1.0, 0.0)) * 2.0
         + S(vec2(-1.0, -1.0)) + S(vec2(0.0, -1.0)) * 2.0 + S(vec2(1.0, -1.0));
  gl_FragColor = vec4(s / 16.0, 1.0);
}
`;

const ACCUMULATE_SHADER = /* glsl */ `
precision highp float;
uniform sampler2D uSrc;
uniform float uWeight;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uSrc, vUv).rgb * uWeight, 1.0);
}
`;

// ---------------------------------------------------------------------------------------------
// Composite: HDR scene + bloom + depth -> graded LDR (sRGB-encoded).
// ---------------------------------------------------------------------------------------------

const COMPOSITE_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uSceneTex;
uniform sampler2D uDepthTex;
uniform sampler2D uBloomTex;
uniform vec2 uResolution;
uniform int uMode; // 0=cinema, 1=ink, 2=pixel, 3=whitebox, 4=illustrated-2d
uniform float uPixelSize;
uniform float uOutlineStrength;
uniform float uVignetteAmount;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uFocusDist;
uniform float uApertureK;   // lens aperture diameter (m) x focal length (px): thin-lens CoC scale
uniform float uMaxCocPx;
uniform int uEnableDepthFx;
uniform float uWhipBlur;
uniform float uExposure;
uniform float uBloomIntensity;
uniform float uAgxContrast;
uniform float uAgxPower;
uniform float uAgxSaturation;
uniform float uJitterSeed;
// Film look (F8): grade, tilt-shift band, distance haze, archival sepia.
uniform float uLookSat;
uniform float uLookContrast;
uniform float uLookWarmth;
uniform float uTiltShift;
uniform float uHaze;
uniform float uSepia;

varying vec2 vUv;

${SHARED_GLSL}
${THREE.ShaderChunk.tonemapping_pars_fragment}

// AgX (three.js / Filament / Blender) with a "punchy" look applied in AgX log space before the
// outset, as Blender does: filmic highlight roll-off without the hue skews of per-channel ACES fits
// (saturated reds stay red instead of going salmon), and shadows that are not crushed.
vec3 agxFilm(vec3 color) {
  const mat3 AgXInsetMatrix = mat3(
    vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859)
  );
  const mat3 AgXOutsetMatrix = mat3(
    vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
  );
  const float AgxMinEv = -12.47393;
  const float AgxMaxEv = 4.026069;
  color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
  color = AgXInsetMatrix * color;
  color = max(color, 1e-10);
  color = log2(color);
  color = (color - AgxMinEv) / (AgxMaxEv - AgxMinEv);
  // Log-space contrast pivoting on mid grey (0.18 encodes to 0.606): mid tones keep their level.
  // Only above the pivot: below it the AgX curve is kept, so shadows keep their detail (the
  // reference films crush 1-4% of pixels to black; a symmetric contrast crushed 6-12%).
  color = mix(color, (color - 0.606) * uAgxContrast + 0.606, step(vec3(0.606), color));
  color = clamp(color, 0.0, 1.0);
  color = agxDefaultContrastApprox(color);
  color = pow(max(color, vec3(0.0)), vec3(uAgxPower));
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = l + uAgxSaturation * (color - l);
  color = AgXOutsetMatrix * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
  return clamp(color, 0.0, 1.0);
}

vec3 linearToSrgb(vec3 lin) {
  vec3 c = clamp(lin, 0.0, 1.0);
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

vec3 filmOut(vec3 hdr) {
  return linearToSrgb(agxFilm(hdr * uExposure));
}

float readLinearEyeDepth(vec2 uv) {
  float z_b = texture2D(uDepthTex, clamp(uv, 0.0005, 0.9995)).x;
  float z_n = 2.0 * z_b - 1.0;
  return (2.0 * uCameraNear * uCameraFar) /
         max(1e-4, uCameraFar + uCameraNear - z_n * (uCameraFar - uCameraNear));
}

// Thin-lens circle of confusion in pixels: c = A * f * |1/focus - 1/depth|. Wide shots focused far
// away get deep focus on their own; close-ups get a soft background, as with a real lens.
float cocPx(float depth) {
  return min(uMaxCocPx, uApertureK * abs(1.0 / uFocusDist - 1.0 / max(depth, 0.05)));
}

float centerDepthDelta(float cDepth, float sDepth) {
  float d = cDepth - sDepth;
  return smoothstep(0.015, 0.07, d) * (1.0 - smoothstep(0.24, 0.55, d));
}

float computeScreenSpaceContactAo(vec2 uv, float centerDepth, vec2 texel) {
  if (centerDepth > uCameraFar * 0.68 || centerDepth > 120.0) return 1.0;
  float occ = 0.0;
  float rot = detHash(floor(uv * uResolution)) * 6.2831853;
  float cs = cos(rot);
  float sn = sin(rot);
  float resScale = clamp(uResolution.y / 720.0, 0.75, 2.2);
  float radiusPx = clamp(16.0 / max(1.2, centerDepth * 0.42), 3.5, 16.0) * resScale;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float ang = fi * 0.78539816 + 0.24;
    float ring = (mod(fi, 2.0) < 0.5) ? 0.44 : 1.0;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 rotDir = vec2(dir.x * cs - dir.y * sn, dir.x * sn + dir.y * cs);
    vec2 sUv = uv + rotDir * texel * (radiusPx * ring);
    float sampleDepth = readLinearEyeDepth(sUv);
    float delta = centerDepth - sampleDepth;
    occ += smoothstep(0.015, 0.075, delta) * (1.0 - smoothstep(0.28, 0.72, delta));
  }
  return clamp(1.0 - (occ / 8.0) * 0.62, 0.44, 1.0);
}

// Scatter-as-gather bokeh: 32 golden-angle taps over the pixel's own CoC, each tap accepted only
// where its own CoC reaches this pixel, with a per-pixel rotation so no ghost copies line up.
// Background taps are limited to the centre's CoC so sharp subjects never bleed onto blur.
vec3 sampleBokeh(vec2 uv, float centerDepth, float centerCoc, vec2 texel) {
  vec3 acc = texture2D(uSceneTex, uv).rgb;
  float wSum = 1.0;
  float rot = detHash(floor(uv * uResolution) + uJitterSeed * 17.0) * 6.2831853;
  for (int i = 0; i < 32; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 32.0) * centerCoc;
    float theta = fi * 2.39996323 + rot;
    vec2 sUv = clamp(uv + vec2(cos(theta), sin(theta)) * texel * r, 0.001, 0.999);
    float sDepth = readLinearEyeDepth(sUv);
    float sCoc = cocPx(sDepth);
    if (sDepth > centerDepth) sCoc = min(sCoc, centerCoc);
    float w = clamp(sCoc - r + 1.0, 0.0, 1.0);
    acc += texture2D(uSceneTex, sUv).rgb * w;
    wSum += w;
  }
  return acc / wSum;
}

vec3 sampleOpticalDiscBlur(sampler2D tex, vec2 uv, vec2 radius) {
  vec3 acc = texture2D(tex, uv).rgb * 2.0;
  acc += texture2D(tex, clamp(uv + vec2( radius.x,  0.0), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2(-radius.x,  0.0), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2( 0.0,  radius.y), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2( 0.0, -radius.y), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2( radius.x * 0.72,  radius.y * 0.72), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2(-radius.x * 0.72,  radius.y * 0.72), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2( radius.x * 0.72, -radius.y * 0.72), 0.001, 0.999)).rgb;
  acc += texture2D(tex, clamp(uv + vec2(-radius.x * 0.72, -radius.y * 0.72), 0.001, 0.999)).rgb;
  return acc / 10.0;
}

void main() {
  vec2 texel = 1.0 / uResolution;
  vec2 sampleUv = vUv;

  if (uMode == 2 && uPixelSize > 1.0) {
    vec2 grid = uResolution / uPixelSize;
    sampleUv = (floor(vUv * grid) + 0.5) / grid;
  }

  vec3 col = texture2D(uSceneTex, sampleUv).rgb;
  vec3 bloom = texture2D(uBloomTex, sampleUv).rgb;

  // Style 0: cinema — thin-lens DoF, contact AO, bloom, AgX, grade, depth outline, whip blur.
  if (uMode == 0) {
    float eyeDepth = readLinearEyeDepth(sampleUv);
    if (uEnableDepthFx == 1) {
      float coc = cocPx(eyeDepth);
      if (coc > 0.75) col = sampleBokeh(sampleUv, eyeDepth, coc, texel);
      float ao = computeScreenSpaceContactAo(sampleUv, eyeDepth, texel);
      col *= mix(vec3(0.84, 0.87, 0.92), vec3(1.0), ao) * (0.48 + 0.52 * ao);
    } else if (eyeDepth < uCameraFar * 0.8) {
      float d1 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv + vec2(texel.x * 3.0, 0.0)));
      float d2 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv - vec2(texel.x * 3.0, 0.0)));
      float d3 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv + vec2(0.0, texel.y * 3.0)));
      float d4 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv - vec2(0.0, texel.y * 3.0)));
      col *= clamp(1.0 - (d1 + d2 + d3 + d4) * 0.085, 0.72, 1.0);
    }

    // Bloom is already in exposed units; bring it back to scene units before the shared exposure.
    col += bloom * uBloomIntensity / max(uExposure, 1e-3);
    col = filmOut(col);

    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col *= mix(vec3(0.98, 0.99, 1.03), vec3(1.025, 1.005, 0.975), smoothstep(0.18, 0.84, lum));

    if (uOutlineStrength > 0.02 && eyeDepth < 44.0) {
      float sharpFocusMask = 1.0 - smoothstep(1.5, 5.0, cocPx(eyeDepth));
      vec2 oStep = texel * 1.25;
      float dL = readLinearEyeDepth(sampleUv - vec2(oStep.x, 0.0));
      float dR = readLinearEyeDepth(sampleUv + vec2(oStep.x, 0.0));
      float dU = readLinearEyeDepth(sampleUv + vec2(0.0, oStep.y));
      float dDn = readLinearEyeDepth(sampleUv - vec2(0.0, oStep.y));
      float depthJump =
        (abs(eyeDepth - dL) + abs(eyeDepth - dR) + abs(eyeDepth - dU) + abs(eyeDepth - dDn)) /
        max(1.1, eyeDepth * 0.42);
      float distFade = 1.0 - smoothstep(18.0, 42.0, eyeDepth);
      float silhouetteMask = smoothstep(0.24, 0.62, depthJump) * distFade * sharpFocusMask;
      col = mix(col, vec3(0.08, 0.10, 0.14), clamp(silhouetteMask * uOutlineStrength * 0.88, 0.0, 0.78));
    }

    // Directional blur during whip-pan transitions: average in HDR, tone map once.
    if (uWhipBlur > 0.02) {
      float span = uWhipBlur * 18.0 * texel.x;
      vec3 h = texture2D(uSceneTex, sampleUv).rgb * 0.34;
      h += texture2D(uSceneTex, clamp(sampleUv + vec2(span * 0.45, 0.0), 0.001, 0.999)).rgb * 0.22;
      h += texture2D(uSceneTex, clamp(sampleUv - vec2(span * 0.45, 0.0), 0.001, 0.999)).rgb * 0.22;
      h += texture2D(uSceneTex, clamp(sampleUv + vec2(span, 0.0), 0.001, 0.999)).rgb * 0.11;
      h += texture2D(uSceneTex, clamp(sampleUv - vec2(span, 0.0), 0.001, 0.999)).rgb * 0.11;
      col = mix(col, filmOut(h + bloom * uBloomIntensity / max(uExposure, 1e-3)), clamp(uWhipBlur, 0.0, 0.92));
    }

    // Tilt-shift: the top and bottom of the frame go soft, so the set reads as a miniature.
    if (uTiltShift > 0.01) {
      float band = smoothstep(0.14, 0.46, abs(vUv.y - 0.5));
      float radiusPx = band * uTiltShift * 9.0;
      if (radiusPx > 0.35) {
        vec3 soft = sampleOpticalDiscBlur(uSceneTex, sampleUv, texel * radiusPx);
        col = mix(col, filmOut(soft + bloom * uBloomIntensity / max(uExposure, 1e-3)), clamp(band * 1.15, 0.0, 1.0));
      }
    }
    // Distance haze: far things fade toward a pale, light-coloured air.
    if (uHaze > 0.01 && eyeDepth < uCameraFar * 0.98) {
      float h = uHaze * (1.0 - exp(-max(0.0, eyeDepth - 4.0) / 28.0));
      vec3 air = mix(vec3(0.78, 0.84, 0.92), vec3(0.93, 0.86, 0.74), clamp(uLookWarmth * 0.5 + 0.5, 0.0, 1.0));
      col = mix(col, air, clamp(h * 0.7, 0.0, 0.7));
    }
  }

  // Look grade (every style): saturation, contrast, warm or cool cast, archival sepia.
  {
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uLookSat);
    col = (col - 0.5) * uLookContrast + 0.5;
    col *= vec3(1.0 + 0.07 * uLookWarmth, 1.0 + 0.012 * uLookWarmth, 1.0 - 0.08 * uLookWarmth);
    if (uSepia > 0.01) {
      float sl = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 sepia = vec3(sl * 1.07 + 0.04, sl * 0.93 + 0.02, sl * 0.72);
      col = mix(col, sepia, uSepia);
    }
  }

  // Style 1: ink & painted storybook.
  if (uMode == 1 && uOutlineStrength > 0.01) {
    col = clamp(col, 0.0, 1.0);
    vec3 tl = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  texel.y)).rgb, 0.0, 1.0);
    vec3 l  = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  0.0)).rgb, 0.0, 1.0);
    vec3 bl = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x, -texel.y)).rgb, 0.0, 1.0);
    vec3 t  = clamp(texture2D(uSceneTex, sampleUv + vec2( 0.0,      texel.y)).rgb, 0.0, 1.0);
    vec3 b  = clamp(texture2D(uSceneTex, sampleUv + vec2( 0.0,     -texel.y)).rgb, 0.0, 1.0);
    vec3 tr = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x,  texel.y)).rgb, 0.0, 1.0);
    vec3 r  = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x,  0.0)).rgb, 0.0, 1.0);
    vec3 br = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x, -texel.y)).rgb, 0.0, 1.0);
    vec3 gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
    vec3 gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
    float edge = (length(gx) + length(gy)) * uOutlineStrength;
    float inkMask = smoothstep(0.72, 1.42, edge);
    float paperFiber = (detHash(floor(vUv * uResolution * 0.5)) - 0.5) * 0.026;
    col = clamp(col * vec3(1.03, 1.00, 0.95) + paperFiber, 0.0, 1.0);
    col = mix(col, vec3(0.14, 0.10, 0.08), inkMask * 0.88);
  }

  // Style 2: pixel-3D diorama.
  if (uMode == 2) {
    col = clamp(col, 0.0, 1.0);
    vec2 pxStep = texel * max(1.0, uPixelSize);
    float cL = luma(clamp(texture2D(uSceneTex, sampleUv - vec2(pxStep.x, 0.0)).rgb, 0.0, 1.0));
    float cR = luma(clamp(texture2D(uSceneTex, sampleUv + vec2(pxStep.x, 0.0)).rgb, 0.0, 1.0));
    float cU = luma(clamp(texture2D(uSceneTex, sampleUv + vec2(0.0, pxStep.y)).rgb, 0.0, 1.0));
    float cD = luma(clamp(texture2D(uSceneTex, sampleUv - vec2(0.0, pxStep.y)).rgb, 0.0, 1.0));
    float pxEdge = smoothstep(0.16, 0.36, abs(cR - cL) + abs(cU - cD));
    float tiltBand = smoothstep(0.26, 0.48, abs(vUv.y - 0.52));
    if (tiltBand > 0.02) {
      vec3 blurCol = clamp(sampleOpticalDiscBlur(uSceneTex, sampleUv, pxStep * 1.15), 0.0, 1.0);
      col = mix(col, blurCol, tiltBand * 0.58);
    }
    float lum = luma(col);
    col = mix(vec3(lum), col, 1.08);
    col = floor(col * 28.0 + 0.5) / 28.0;
    col = mix(col, col * 0.52, pxEdge * 0.30 * (1.0 - tiltBand));
    col += bloom * uBloomIntensity;
  }

  // Style 3: whitebox.
  if (uMode == 3) {
    col = clamp(col, 0.0, 1.0);
    col += bloom * uBloomIntensity;
  }

  // Style 4: multi-plane illustrated 2D.
  if (uMode == 4) {
    col = clamp(col, 0.0, 1.0);
    vec3 tl = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  texel.y)).rgb, 0.0, 1.0);
    vec3 l  = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  0.0)).rgb, 0.0, 1.0);
    vec3 bl = clamp(texture2D(uSceneTex, sampleUv + vec2(-texel.x, -texel.y)).rgb, 0.0, 1.0);
    vec3 t  = clamp(texture2D(uSceneTex, sampleUv + vec2( 0.0,      texel.y)).rgb, 0.0, 1.0);
    vec3 b  = clamp(texture2D(uSceneTex, sampleUv + vec2( 0.0,     -texel.y)).rgb, 0.0, 1.0);
    vec3 tr = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x,  texel.y)).rgb, 0.0, 1.0);
    vec3 r  = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x,  0.0)).rgb, 0.0, 1.0);
    vec3 br = clamp(texture2D(uSceneTex, sampleUv + vec2( texel.x, -texel.y)).rgb, 0.0, 1.0);
    vec3 gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
    vec3 gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
    float edge = (length(gx) + length(gy)) * uOutlineStrength;
    float penMask = smoothstep(0.64, 1.34, edge);
    float planeDof = smoothstep(0.30, 0.50, abs(vUv.y - 0.53));
    if (planeDof > 0.02) {
      vec3 cardBlur = clamp(sampleOpticalDiscBlur(uSceneTex, sampleUv, texel * (2.4 * planeDof)), 0.0, 1.0);
      col = mix(col, cardBlur, planeDof * 0.45);
    }
    vec2 paperCoord = vUv * uResolution * 0.42;
    float paperWeave =
      sin(paperCoord.x * 0.85) * cos(paperCoord.y * 0.85) * 0.012 +
      (detHash(floor(paperCoord)) - 0.5) * 0.022;
    col = clamp(col * vec3(1.02, 1.005, 0.975) + paperWeave, 0.0, 1.0);
    col = mix(col, vec3(0.11, 0.13, 0.19), penMask * 0.84 * (1.0 - planeDof * 0.5));
    col += bloom * uBloomIntensity;
  }

  vec2 centered = (vUv - 0.5) * vec2(1.06, 0.96);
  float vig = 1.0 - dot(centered, centered) * uVignetteAmount * 1.28;
  col *= clamp(vig, 0.62, 1.0);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------------------------
// Final: FXAA (Lottes, console variant) on the graded image, then grain and the HUD on top so
// captions stay pixel-crisp.
// ---------------------------------------------------------------------------------------------

const FINAL_SHADER = /* glsl */ `
precision highp float;
uniform sampler2D uLdrTex;
uniform sampler2D uHudTex;
uniform vec2 uResolution;
uniform int uFxaa;
uniform float uGrainAmount;
uniform float uFramePhase;
varying vec2 vUv;
${SHARED_GLSL}

vec3 fxaa(vec2 uv, vec2 texel) {
  vec3 rgbNW = texture2D(uLdrTex, uv + vec2(-1.0, -1.0) * texel).rgb;
  vec3 rgbNE = texture2D(uLdrTex, uv + vec2( 1.0, -1.0) * texel).rgb;
  vec3 rgbSW = texture2D(uLdrTex, uv + vec2(-1.0,  1.0) * texel).rgb;
  vec3 rgbSE = texture2D(uLdrTex, uv + vec2( 1.0,  1.0) * texel).rgb;
  vec3 rgbM  = texture2D(uLdrTex, uv).rgb;
  vec3 lw = vec3(0.299, 0.587, 0.114);
  float lNW = dot(rgbNW, lw), lNE = dot(rgbNE, lw), lSW = dot(rgbSW, lw), lSE = dot(rgbSE, lw);
  float lM = dot(rgbM, lw);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.0312, lMax * 0.125)) return rgbM;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * (0.25 / 8.0), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * texel;
  vec3 rgbA = 0.5 * (
    texture2D(uLdrTex, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture2D(uLdrTex, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture2D(uLdrTex, uv + dir * -0.5).rgb +
    texture2D(uLdrTex, uv + dir * 0.5).rgb);
  float lB = dot(rgbB, lw);
  return (lB < lMin || lB > lMax) ? rgbA : rgbB;
}

void main() {
  vec2 texel = 1.0 / uResolution;
  vec3 col = uFxaa == 1 ? fxaa(vUv, texel) : texture2D(uLdrTex, vUv).rgb;

  // Deterministic, time-locked film grain (no Math.random), weighted to the mid-tones.
  if (uGrainAmount > 0.0005) {
    float n = detHash(floor(vUv * uResolution) + vec2(uFramePhase * 13.0, uFramePhase * 7.0)) - 0.5;
    float midtoneWeight = 0.55 + 0.45 * (1.0 - abs(luma(col) * 2.0 - 1.0));
    col += n * uGrainAmount * midtoneWeight;
  }

  vec4 hud = texture2D(uHudTex, vUv);
  col = mix(col, hud.rgb, hud.a);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/**
 * House exposure for AgX (with contrast 1.15 and look power 1.1): scene mid grey lands on the
 * same display grey the previous ACES fit gave (0.49 vs 0.48), highlights roll off softly instead
 * of clipping, and the deepest shadows keep a little detail.
 */
const AGX_BASE_EXPOSURE = 1.1;
/** Lens aperture diameter in metres (≈ 50 mm at f/4): a gentle, miniature-friendly depth of field. */
const APERTURE_DIAMETER_M = 0.012;

interface BloomParams {
  threshold: number;
  intensity: number;
  preGain: number;
}

function bloomParamsFor(mode: number, exposure: number): BloomParams | null {
  switch (mode) {
    case 0:
      return { threshold: 0.9, intensity: 0.55, preGain: exposure };
    case 2:
      return { threshold: 0.74, intensity: 0.5, preGain: 1 };
    case 3:
      return { threshold: 0.8, intensity: 0.32, preGain: 1 };
    case 4:
      return { threshold: 0.74, intensity: 0.4, preGain: 1 };
    default:
      return null;
  }
}

function makeHalfFloatTarget(w: number, h: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
}

export interface PostRenderOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  postConfig: PostPassConfig;
  timeSec: number;
  focusDistanceM?: number;
  /** Aperture multiplier (1 = house lens, 0 = pinhole / everything sharp). */
  dofStrength01?: number;
  whipBlur01?: number;
  /** The film's look (grade, tilt-shift, haze, vignette) and the archival sepia of the moment. */
  look?: {
    saturation: number;
    contrast: number;
    warmth: number;
    tiltShift01: number;
    haze01: number;
    vignette01?: number;
    sepia01?: number;
  };
  hudDirty?: boolean;
  /**
   * Final-quality sub-frame accumulation. Sub-frames 0..count-1 are averaged in HDR before the
   * post chain runs once on the last one; the depth used for DoF/AO is the last sub-frame's, so
   * callers render the shutter-centre sample last.
   */
  subframe?: { index: number; count: number };
}

export class StylePostProcessor {
  private depthTexture: THREE.DepthTexture;
  private renderTarget: THREE.WebGLRenderTarget;
  private accumTarget: THREE.WebGLRenderTarget | null = null;
  private ldrTarget: THREE.WebGLRenderTarget;
  private bloomMips: THREE.WebGLRenderTarget[] = [];
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeometry = new THREE.PlaneGeometry(2, 2);
  private readonly quad: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly finalMaterial: THREE.ShaderMaterial;
  private readonly bloomDownMaterial: THREE.ShaderMaterial;
  private readonly bloomUpMaterial: THREE.ShaderMaterial;
  private readonly accumulateMaterial: THREE.ShaderMaterial;
  private readonly blackBloom: THREE.DataTexture;
  private hudTexture: THREE.CanvasTexture;
  private hudWidth: number;
  private hudHeight: number;
  private width: number;
  private height: number;
  private exposureMultiplier = 1;
  private depthFx: boolean;
  private bloomLevels: number;

  constructor(
    widthPx: number,
    heightPx: number,
    private readonly hudCanvas: HTMLCanvasElement,
    samples = 2,
  ) {
    this.width = widthPx;
    this.height = heightPx;
    this.depthFx = samples > 0;
    this.bloomLevels = samples > 0 ? 6 : 4;
    this.depthTexture = this.createDepthTexture(widthPx, heightPx);
    this.renderTarget = this.createSceneRenderTarget(widthPx, heightPx, samples, this.depthTexture);
    this.ldrTarget = this.createLdrTarget(widthPx, heightPx);
    this.hudWidth = hudCanvas.width;
    this.hudHeight = hudCanvas.height;
    this.hudTexture = this.createHudTexture();
    this.blackBloom = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.blackBloom.needsUpdate = true;

    const quadMaterial = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: POST_VERTEX_SHADER,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });

    this.material = quadMaterial(COMPOSITE_SHADER, {
      uSceneTex: { value: this.renderTarget.texture },
      uDepthTex: { value: this.depthTexture },
      uBloomTex: { value: this.blackBloom },
      uResolution: { value: new THREE.Vector2(widthPx, heightPx) },
      uMode: { value: 0 },
      uPixelSize: { value: 1 },
      uOutlineStrength: { value: 0 },
      uVignetteAmount: { value: 0.22 },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 700.0 },
      uFocusDist: { value: 4.5 },
      uApertureK: { value: 0 },
      uMaxCocPx: { value: 14 },
      uEnableDepthFx: { value: this.depthFx ? 1 : 0 },
      uWhipBlur: { value: 0 },
      uExposure: { value: AGX_BASE_EXPOSURE },
      uBloomIntensity: { value: 0 },
      uAgxContrast: { value: 1.15 },
      uAgxPower: { value: 1.1 },
      uAgxSaturation: { value: 1.18 },
      uJitterSeed: { value: 0 },
      uLookSat: { value: 1 },
      uLookContrast: { value: 1 },
      uLookWarmth: { value: 0 },
      uTiltShift: { value: 0 },
      uHaze: { value: 0 },
      uSepia: { value: 0 },
      toneMappingExposure: { value: 1 },
    });
    this.finalMaterial = quadMaterial(FINAL_SHADER, {
      uLdrTex: { value: this.ldrTarget.texture },
      uHudTex: { value: this.hudTexture },
      uResolution: { value: new THREE.Vector2(widthPx, heightPx) },
      uFxaa: { value: 1 },
      uGrainAmount: { value: 0.022 },
      uFramePhase: { value: 0 },
    });
    this.bloomDownMaterial = quadMaterial(BLOOM_DOWN_SHADER, {
      uSrc: { value: null },
      uSrcTexel: { value: new THREE.Vector2() },
      uPrefilter: { value: 0 },
      uThreshold: { value: 0.9 },
      uKnee: { value: 0.45 },
      uPreGain: { value: 1 },
    });
    this.bloomUpMaterial = quadMaterial(BLOOM_UP_SHADER, {
      uSrc: { value: null },
      uSrcTexel: { value: new THREE.Vector2() },
    });
    this.bloomUpMaterial.blending = THREE.CustomBlending;
    this.bloomUpMaterial.blendSrc = THREE.OneFactor;
    this.bloomUpMaterial.blendDst = THREE.OneFactor;
    this.bloomUpMaterial.transparent = true;
    this.accumulateMaterial = quadMaterial(ACCUMULATE_SHADER, {
      uSrc: { value: null },
      uWeight: { value: 1 },
    });
    this.accumulateMaterial.blending = THREE.CustomBlending;
    this.accumulateMaterial.blendSrc = THREE.OneFactor;
    this.accumulateMaterial.blendDst = THREE.OneFactor;
    this.accumulateMaterial.transparent = true;

    this.quad = new THREE.Mesh(this.quadGeometry, this.material);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.rebuildBloomChain();
  }

  private createDepthTexture(widthPx: number, heightPx: number): THREE.DepthTexture {
    const dt = new THREE.DepthTexture(widthPx, heightPx, THREE.UnsignedIntType);
    dt.minFilter = THREE.NearestFilter;
    dt.magFilter = THREE.NearestFilter;
    return dt;
  }

  private createSceneRenderTarget(
    widthPx: number,
    heightPx: number,
    samples: number,
    depthTexture: THREE.DepthTexture,
  ): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(widthPx, heightPx, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      samples,
      depthTexture,
    });
  }

  private createLdrTarget(widthPx: number, heightPx: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(widthPx, heightPx, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    // Holds sRGB-encoded bytes; read back as-is by the final pass.
    t.texture.colorSpace = THREE.NoColorSpace;
    return t;
  }

  private createHudTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.hudCanvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    // 2D canvas bytes are already display sRGB; composited after the grade.
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  private rebuildBloomChain(): void {
    for (const t of this.bloomMips) t.dispose();
    this.bloomMips = [];
    let w = Math.floor(this.width / 2);
    let h = Math.floor(this.height / 2);
    for (let i = 0; i < this.bloomLevels && w >= 4 && h >= 4; i += 1) {
      this.bloomMips.push(makeHalfFloatTarget(w, h));
      w = Math.floor(w / 2);
      h = Math.floor(h / 2);
    }
  }

  /** Exposure multiplier from the active light plan (1 = the house calibration). */
  setExposure(multiplier: number): void {
    this.exposureMultiplier = Math.max(0.2, Math.min(3, multiplier));
    this.material.uniforms.uExposure!.value = AGX_BASE_EXPOSURE * this.exposureMultiplier;
  }

  resize(widthPx: number, heightPx: number): void {
    this.width = widthPx;
    this.height = heightPx;
    this.renderTarget.setSize(widthPx, heightPx);
    this.accumTarget?.setSize(widthPx, heightPx);
    this.ldrTarget.setSize(widthPx, heightPx);
    (this.material.uniforms.uResolution!.value as THREE.Vector2).set(widthPx, heightPx);
    (this.finalMaterial.uniforms.uResolution!.value as THREE.Vector2).set(widthPx, heightPx);
    this.rebuildBloomChain();
  }

  syncHudCanvasDimensions(): void {
    if (this.hudCanvas.width !== this.hudWidth || this.hudCanvas.height !== this.hudHeight) {
      this.hudTexture.dispose();
      this.hudWidth = this.hudCanvas.width;
      this.hudHeight = this.hudCanvas.height;
      this.hudTexture = this.createHudTexture();
      this.finalMaterial.uniforms.uHudTex!.value = this.hudTexture;
    }
  }

  setMultisampleCount(samples: number): void {
    this.depthFx = samples > 0;
    this.material.uniforms.uEnableDepthFx!.value = this.depthFx ? 1 : 0;
    const levels = samples > 0 ? 6 : 4;
    if (levels !== this.bloomLevels) {
      this.bloomLevels = levels;
      this.rebuildBloomChain();
    }
    if (this.renderTarget.samples === samples) return;
    const w = this.renderTarget.width;
    const h = this.renderTarget.height;
    this.renderTarget.dispose();
    this.depthTexture.dispose();
    this.depthTexture = this.createDepthTexture(w, h);
    this.renderTarget = this.createSceneRenderTarget(w, h, samples, this.depthTexture);
    this.material.uniforms.uSceneTex!.value = this.renderTarget.texture;
    this.material.uniforms.uDepthTex!.value = this.depthTexture;
  }

  private drawQuad(
    renderer: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    target: THREE.WebGLRenderTarget | null,
    clear = true,
  ): void {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    if (clear) renderer.clear(true, false, false);
    renderer.render(this.quadScene, this.quadCamera);
  }

  private renderBloom(renderer: THREE.WebGLRenderer, source: THREE.Texture, params: BloomParams): THREE.Texture {
    const mips = this.bloomMips;
    if (mips.length === 0) return this.blackBloom;
    const down = this.bloomDownMaterial.uniforms;
    down.uThreshold!.value = params.threshold;
    down.uPreGain!.value = params.preGain;
    let src: THREE.Texture = source;
    let srcW = this.width;
    let srcH = this.height;
    for (let i = 0; i < mips.length; i += 1) {
      down.uSrc!.value = src;
      (down.uSrcTexel!.value as THREE.Vector2).set(1 / srcW, 1 / srcH);
      down.uPrefilter!.value = i === 0 ? 1 : 0;
      this.drawQuad(renderer, this.bloomDownMaterial, mips[i]!);
      src = mips[i]!.texture;
      srcW = mips[i]!.width;
      srcH = mips[i]!.height;
    }
    const up = this.bloomUpMaterial.uniforms;
    for (let i = mips.length - 1; i > 0; i -= 1) {
      up.uSrc!.value = mips[i]!.texture;
      (up.uSrcTexel!.value as THREE.Vector2).set(1 / mips[i]!.width, 1 / mips[i]!.height);
      this.drawQuad(renderer, this.bloomUpMaterial, mips[i - 1]!, false);
    }
    return mips[0]!.texture;
  }

  render(options: PostRenderOptions): void {
    const {
      renderer,
      scene,
      camera,
      postConfig,
      timeSec,
      focusDistanceM,
      dofStrength01,
      whipBlur01 = 0,
      hudDirty = true,
      subframe,
      look,
    } = options;

    renderer.setRenderTarget(this.renderTarget);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    // Final-quality accumulation: average sub-frames in HDR, post-process once on the last one.
    let sceneTexture: THREE.Texture = this.renderTarget.texture;
    if (subframe && subframe.count > 1) {
      if (!this.accumTarget) this.accumTarget = makeHalfFloatTarget(this.width, this.height);
      if (subframe.index === 0) {
        const prevColor = renderer.getClearColor(new THREE.Color());
        const prevAlpha = renderer.getClearAlpha();
        renderer.setRenderTarget(this.accumTarget);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, false, false);
        renderer.setClearColor(prevColor, prevAlpha);
      }
      this.accumulateMaterial.uniforms.uSrc!.value = this.renderTarget.texture;
      this.accumulateMaterial.uniforms.uWeight!.value = 1 / subframe.count;
      this.drawQuad(renderer, this.accumulateMaterial, this.accumTarget, false);
      if (subframe.index < subframe.count - 1) {
        renderer.setRenderTarget(null);
        return;
      }
      sceneTexture = this.accumTarget.texture;
    }

    const modeInt =
      postConfig.kind === "ink-outline-paint"
        ? 1
        : postConfig.kind === "pixel-quantize"
          ? 2
          : postConfig.kind === "whitebox-crisp"
            ? 3
            : postConfig.kind === "illustrated-2d-paper"
              ? 4
              : 0;

    const u = this.material.uniforms;
    const exposure = AGX_BASE_EXPOSURE * this.exposureMultiplier;
    const bloom = bloomParamsFor(modeInt, exposure);
    u.uBloomTex!.value = bloom ? this.renderBloom(renderer, sceneTexture, bloom) : this.blackBloom;
    u.uBloomIntensity!.value = bloom ? bloom.intensity / Math.max(1, this.bloomMips.length * 0.5) : 0;

    const focalPx = this.height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const resScale = Math.max(0.75, Math.min(2.2, this.height / 720));
    u.uSceneTex!.value = sceneTexture;
    u.uMode!.value = modeInt;
    u.uPixelSize!.value = postConfig.pixelSize;
    u.uOutlineStrength!.value = postConfig.outlineStrength;
    u.uVignetteAmount!.value = look?.vignette01 ?? postConfig.vignetteAmount;
    u.uLookSat!.value = look?.saturation ?? 1;
    u.uLookContrast!.value = look?.contrast ?? 1;
    u.uLookWarmth!.value = look?.warmth ?? 0;
    u.uTiltShift!.value = look?.tiltShift01 ?? 0;
    u.uHaze!.value = look?.haze01 ?? 0;
    u.uSepia!.value = look?.sepia01 ?? 0;
    u.uCameraNear!.value = camera.near;
    u.uCameraFar!.value = camera.far;
    u.uFocusDist!.value = Math.max(0.3, focusDistanceM ?? 4.5);
    u.uApertureK!.value =
      APERTURE_DIAMETER_M * Math.max(0, Math.min(1.5, dofStrength01 ?? 1)) * focalPx;
    u.uMaxCocPx!.value = 14 * resScale;
    u.uWhipBlur!.value = Math.max(0, Math.min(1, whipBlur01));
    u.uJitterSeed!.value = subframe ? subframe.index : 0;
    this.drawQuad(renderer, this.material, this.ldrTarget);

    const f = this.finalMaterial.uniforms;
    // Pixel art keeps its hard pixel edges.
    f.uFxaa!.value = modeInt === 2 ? 0 : 1;
    f.uGrainAmount!.value = postConfig.grainAmount;
    // Quantize to a 1/120 s grid so float jitter never shifts the grain hash.
    f.uFramePhase!.value = Math.round(timeSec * 120) / 120;
    if (hudDirty) this.hudTexture.needsUpdate = true;
    this.drawQuad(renderer, this.finalMaterial, null);
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.accumTarget?.dispose();
    this.ldrTarget.dispose();
    for (const t of this.bloomMips) t.dispose();
    this.depthTexture.dispose();
    this.hudTexture.dispose();
    this.blackBloom.dispose();
    this.quadGeometry.dispose();
    this.material.dispose();
    this.finalMaterial.dispose();
    this.bloomDownMaterial.dispose();
    this.bloomUpMaterial.dispose();
    this.accumulateMaterial.dispose();
  }
}
