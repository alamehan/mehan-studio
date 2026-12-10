import type { PostPassConfig } from "@mehan-studio/styles";
import * as THREE from "three";

const POST_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uSceneTex;
uniform sampler2D uDepthTex;
uniform sampler2D uHudTex;
uniform vec2 uResolution;
uniform int uMode; // 0=cinema, 1=ink, 2=pixel, 3=whitebox, 4=illustrated-2d
uniform float uPixelSize;
uniform float uOutlineStrength;
uniform float uGrainAmount;
uniform float uVignetteAmount;
uniform float uFramePhase;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uFocusDist;
uniform float uDofStrength;
uniform int uEnableDepthFx;
uniform float uWhipBlur;
uniform float uExposure;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float detHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Converts hardware non-linear depth [0..1] into positive linear eye-space distance in meters [near..far]
float readLinearEyeDepth(vec2 uv) {
  float z_b = texture2D(uDepthTex, clamp(uv, 0.0005, 0.9995)).x;
  float z_n = 2.0 * z_b - 1.0;
  return (2.0 * uCameraNear * uCameraFar) /
         max(1e-4, uCameraFar + uCameraNear - z_n * (uCameraFar - uCameraNear));
}

// Narkowicz / Hill ACES Filmic curve in linear HDR space
vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// IEC 61966-2-1 Linear -> sRGB OETF
vec3 linearToSrgb(vec3 lin) {
  vec3 c = clamp(lin, 0.0, 1.0);
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

// Single-pass 8-tap Dual-Ring Resolution-Scaled SSAO from 24-bit hardware DepthTexture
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
    float rangeCheck = smoothstep(0.015, 0.075, delta) * (1.0 - smoothstep(0.28, 0.72, delta));
    occ += rangeCheck;
  }
  return clamp(1.0 - (occ / 8.0) * 0.62, 0.44, 1.0);
}

// 12-tap Golden-Angle Vogel Optical Bokeh with strict foreground/background bleed protection
vec3 sampleDepthAwareBokeh(vec2 uv, float centerDepth, float centerCoc, vec2 texel) {
  vec3 baseCol = texture2D(uSceneTex, uv).rgb;
  float weightSum = 1.25;
  vec3 acc = baseCol * weightSum;
  float resScale = clamp(uResolution.y / 720.0, 0.75, 2.2);
  float maxRadiusPx = centerCoc * 12.8 * resScale * clamp(uDofStrength, 0.0, 1.35);

  for (int i = 0; i < 12; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 12.0) * maxRadiusPx;
    float theta = fi * 2.39996323;
    vec2 sUv = clamp(uv + vec2(cos(theta), sin(theta)) * texel * r, 0.001, 0.999);
    float sDepth = readLinearEyeDepth(sUv);
    float sBand = max(1.15, uFocusDist * 0.25);
    float sCoc = clamp((abs(sDepth - uFocusDist) - sBand) / max(3.2, uFocusDist * 1.25), 0.0, 1.0);
    // Prevent sharp foreground edges from smearing onto blurred background & vice versa
    float w = (sDepth < centerDepth - 0.35) ? sCoc : max(centerCoc * 0.72, sCoc);
    w = max(0.06, w);
    vec3 sCol = texture2D(uSceneTex, sUv).rgb;
    float highlightWeight = 1.0 + max(0.0, luma(sCol) - 0.9) * 0.55;
    acc += sCol * w * highlightWeight;
    weightSum += w * highlightWeight;
  }
  return acc / max(1e-4, weightSum);
}

// 8-tap Dual-Radius Resolution-Scaled Soft Filmic Bloom (inner tight glow + wide atmospheric halo)
vec3 sampleSoftBloom(sampler2D tex, vec2 uv, vec2 texel, float threshold) {
  float resScale = clamp(uResolution.y / 720.0, 0.75, 2.2);
  vec2 stepA = texel * 2.4 * resScale;
  vec2 stepB = texel * 6.0 * resScale;
  vec3 acc = vec3(0.0);
  vec2 dirs[4];
  dirs[0] = vec2(-1.0, -1.0);
  dirs[1] = vec2( 1.0, -1.0);
  dirs[2] = vec2(-1.0,  1.0);
  dirs[3] = vec2( 1.0,  1.0);
  for (int i = 0; i < 4; i++) {
    vec3 sA = texture2D(tex, clamp(uv + dirs[i] * stepA, 0.001, 0.999)).rgb;
    float bA = max(0.0, max(max(sA.r, sA.g), sA.b) - threshold);
    acc += sA * bA * 0.22;

    vec3 sB = texture2D(tex, clamp(uv + dirs[i] * stepB, 0.001, 0.999)).rgb;
    float bB = max(0.0, max(max(sB.r, sB.g), sB.b) - threshold);
    acc += sB * bB * 0.14;
  }
  return acc;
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

  // Pixel quantization mode (Style 2: pixel-diorama — Octopath HD-2D look)
  if (uMode == 2 && uPixelSize > 1.0) {
    vec2 grid = uResolution / uPixelSize;
    sampleUv = (floor(vUv * grid) + 0.5) / grid;
  }

  vec4 sceneCol = texture2D(uSceneTex, sampleUv);
  vec3 col = sceneCol.rgb;

  // Style 0: Tactical 3D Cinema — Linear HDR Depth Contact AO + True Focal Bokeh + Soft Bloom + ACESFilmic -> sRGB
  if (uMode == 0) {
    if (uEnableDepthFx == 1) {
      float eyeDepth = readLinearEyeDepth(sampleUv);
      if (uDofStrength > 0.02) {
        float focalBand = max(1.15, uFocusDist * 0.25);
        float coc = clamp((abs(eyeDepth - uFocusDist) - focalBand) / max(3.2, uFocusDist * 1.25), 0.0, 1.0);
        if (coc > 0.05) {
          col = sampleDepthAwareBokeh(sampleUv, eyeDepth, coc, texel);
        }
      }
      float ao = computeScreenSpaceContactAo(sampleUv, eyeDepth, texel);
      // Rich tactile contact shadow darkening tinted gently cool-slate in deep crevices
      col *= mix(vec3(0.84, 0.87, 0.92), vec3(1.0), ao) * (0.48 + 0.52 * ao);
    } else {
      // Lightweight Draft contact AO (4 taps) keeping Draft preview fast yet grounded
      float eyeDepth = readLinearEyeDepth(sampleUv);
      if (eyeDepth < uCameraFar * 0.8) {
        float d1 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv + vec2(texel.x * 3.0, 0.0)));
        float d2 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv - vec2(texel.x * 3.0, 0.0)));
        float d3 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv + vec2(0.0, texel.y * 3.0)));
        float d4 = centerDepthDelta(eyeDepth, readLinearEyeDepth(sampleUv - vec2(0.0, texel.y * 3.0)));
        col *= clamp(1.0 - (d1 + d2 + d3 + d4) * 0.085, 0.72, 1.0);
      }
    }

    // Linear HDR soft highlight bloom before filmic compression
    vec3 bloom = sampleSoftBloom(uSceneTex, sampleUv, texel * 1.5, 0.85);
    col += bloom * 0.34;

    // Single-pass ACES Filmic exposure & Linear -> sRGB display encoding
    col = acesFilmic(col * uExposure);
    col = linearToSrgb(col);

    // Subtle warm golden highlights & cool twilight shadow balance
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col *= mix(vec3(0.98, 0.99, 1.03), vec3(1.025, 1.005, 0.975), smoothstep(0.18, 0.84, lum));

    // SegmentZero-inspired crisp Depth-Discontinuity Stylized Ink Outline on IN-FOCUS foreground/midground silhouettes only
    if (uOutlineStrength > 0.02) {
      float cD = readLinearEyeDepth(sampleUv);
      if (cD < 44.0) {
        float cBand = max(1.15, uFocusDist * 0.25);
        float cCoc = uDofStrength > 0.02
          ? clamp((abs(cD - uFocusDist) - cBand) / max(3.2, uFocusDist * 1.25), 0.0, 1.0)
          : 0.0;
        float sharpFocusMask = 1.0 - smoothstep(0.12, 0.48, cCoc);
        vec2 oStep = texel * 1.25;
        float dL = readLinearEyeDepth(sampleUv - vec2(oStep.x, 0.0));
        float dR = readLinearEyeDepth(sampleUv + vec2(oStep.x, 0.0));
        float dU = readLinearEyeDepth(sampleUv + vec2(0.0, oStep.y));
        float dDn = readLinearEyeDepth(sampleUv - vec2(0.0, oStep.y));
        float depthJump =
          (abs(cD - dL) + abs(cD - dR) + abs(cD - dU) + abs(cD - dDn)) /
          max(1.1, cD * 0.42);
        float distFade = 1.0 - smoothstep(18.0, 42.0, cD);
        float silhouetteMask = smoothstep(0.24, 0.62, depthJump) * distFade * sharpFocusMask;
        col = mix(col, vec3(0.08, 0.10, 0.14), clamp(silhouetteMask * uOutlineStrength * 0.88, 0.0, 0.78));
      }
    }

    // Directional horizontal motion blur during real whip-pan transitions
    if (uWhipBlur > 0.02) {
      vec3 blurAcc = col * 0.34;
      float span = uWhipBlur * 18.0 * texel.x;
      blurAcc += linearToSrgb(acesFilmic(texture2D(uSceneTex, clamp(sampleUv + vec2(span * 0.45, 0.0), 0.001, 0.999)).rgb * uExposure)) * 0.22;
      blurAcc += linearToSrgb(acesFilmic(texture2D(uSceneTex, clamp(sampleUv - vec2(span * 0.45, 0.0), 0.001, 0.999)).rgb * uExposure)) * 0.22;
      blurAcc += linearToSrgb(acesFilmic(texture2D(uSceneTex, clamp(sampleUv + vec2(span, 0.0), 0.001, 0.999)).rgb * uExposure)) * 0.11;
      blurAcc += linearToSrgb(acesFilmic(texture2D(uSceneTex, clamp(sampleUv - vec2(span, 0.0), 0.001, 0.999)).rgb * uExposure)) * 0.11;
      col = mix(col, blurAcc, clamp(uWhipBlur, 0.0, 0.92));
    }
  }

  // Style 1: Ink & Painted Storybook — Multi-channel Sobel sepia ink lines + warm gouache paper stipple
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
    float colorGrad = length(gx) + length(gy);
    float edge = colorGrad * uOutlineStrength;
    float inkMask = smoothstep(0.72, 1.42, edge);

    float paperFiber = (detHash(floor(vUv * uResolution * 0.5)) - 0.5) * 0.026;
    col = clamp(col * vec3(1.03, 1.00, 0.95) + paperFiber, 0.0, 1.0);
    col = mix(col, vec3(0.14, 0.10, 0.08), inkMask * 0.88);
  }

  // Style 2: Crisp Pixel-3D Diorama — HD-2D miniature tilt-shift + pixel sprite outline + jewel bloom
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
    col += sampleSoftBloom(uSceneTex, sampleUv, pxStep * 1.1, 0.74) * 0.42;
  }

  // Style 3: Architectural Crash-Test Whitebox — crisp specular bloom on #ff4d00 & cyan glass
  if (uMode == 3) {
    col = clamp(col, 0.0, 1.0);
    col += sampleSoftBloom(uSceneTex, sampleUv, texel * 1.2, 0.80) * 0.28;
  }

  // Style 4: Multi-Plane Illustrated 2D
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
    col += sampleSoftBloom(uSceneTex, sampleUv, texel * 1.4, 0.74) * 0.34;
  }

  // Elliptical optical lens vignette
  vec2 centered = (vUv - 0.5) * vec2(1.06, 0.96);
  float vig = 1.0 - dot(centered, centered) * uVignetteAmount * 1.28;
  col *= clamp(vig, 0.62, 1.0);

  // Overlay-weighted deterministic timestamp-locked film grain (zero Math.random)
  if (uGrainAmount > 0.0005) {
    float n = detHash(floor(vUv * uResolution) + vec2(uFramePhase * 13.0, uFramePhase * 7.0)) - 0.5;
    float midtoneWeight = 0.55 + 0.45 * (1.0 - abs(luma(col) * 2.0 - 1.0));
    col += n * uGrainAmount * midtoneWeight;
  }

  // Alpha-composite crisp sRGB 2D HUD caption & callout layer on top (after 3D tone-mapping & Bokeh!)
  vec4 hud = texture2D(uHudTex, vUv);
  col = mix(col, hud.rgb, hud.a);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Prepend inline helper used by Draft contact AO
const COMPLETE_POST_FRAGMENT_SHADER = POST_FRAGMENT_SHADER.replace(
  "float computeScreenSpaceContactAo",
  `float centerDepthDelta(float cDepth, float sDepth) {
  float d = cDepth - sDepth;
  return smoothstep(0.015, 0.07, d) * (1.0 - smoothstep(0.24, 0.55, d));
}

float computeScreenSpaceContactAo`,
);

export class StylePostProcessor {
  private depthTexture: THREE.DepthTexture;
  private renderTarget: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeometry = new THREE.PlaneGeometry(2, 2);
  private readonly material: THREE.ShaderMaterial;
  private hudTexture: THREE.CanvasTexture;
  private hudWidth: number;
  private hudHeight: number;

  constructor(
    widthPx: number,
    heightPx: number,
    private readonly hudCanvas: HTMLCanvasElement,
    samples = 2,
  ) {
    this.depthTexture = this.createDepthTexture(widthPx, heightPx);
    this.renderTarget = this.createSceneRenderTarget(widthPx, heightPx, samples, this.depthTexture);
    this.hudWidth = hudCanvas.width;
    this.hudHeight = hudCanvas.height;
    this.hudTexture = this.createHudTexture();

    this.material = new THREE.ShaderMaterial({
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: COMPLETE_POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSceneTex: { value: this.renderTarget.texture },
        uDepthTex: { value: this.depthTexture },
        uHudTex: { value: this.hudTexture },
        uResolution: { value: new THREE.Vector2(widthPx, heightPx) },
        uMode: { value: 0 },
        uPixelSize: { value: 1 },
        uOutlineStrength: { value: 0 },
        uGrainAmount: { value: 0.022 },
        uVignetteAmount: { value: 0.22 },
        uFramePhase: { value: 0 },
        uCameraNear: { value: 0.1 },
        uCameraFar: { value: 700.0 },
        uFocusDist: { value: 4.5 },
        uDofStrength: { value: 0.85 },
        uEnableDepthFx: { value: samples > 0 ? 1 : 0 },
        uWhipBlur: { value: 0 },
        uExposure: { value: 0.76 },
      },
    });

    const quad = new THREE.Mesh(this.quadGeometry, this.material);
    this.quadScene.add(quad);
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

  private createHudTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.hudCanvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    // Keep 2D Canvas RGBA bytes in exact sRGB display space (composited after 3D linear->sRGB grade)
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  /** Exposure multiplier from the active light plan (1 = the house calibration). */
  setExposure(multiplier: number): void {
    this.material.uniforms.uExposure!.value = 0.76 * Math.max(0.2, Math.min(3, multiplier));
  }

  resize(widthPx: number, heightPx: number): void {
    this.renderTarget.setSize(widthPx, heightPx);
    (this.material.uniforms.uResolution!.value as THREE.Vector2).set(widthPx, heightPx);
  }

  syncHudCanvasDimensions(): void {
    if (this.hudCanvas.width !== this.hudWidth || this.hudCanvas.height !== this.hudHeight) {
      this.hudTexture.dispose();
      this.hudWidth = this.hudCanvas.width;
      this.hudHeight = this.hudCanvas.height;
      this.hudTexture = this.createHudTexture();
      this.material.uniforms.uHudTex!.value = this.hudTexture;
    }
  }

  setMultisampleCount(samples: number): void {
    this.material.uniforms.uEnableDepthFx!.value = samples > 0 ? 1 : 0;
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

  render(options: {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    postConfig: PostPassConfig;
    timeSec: number;
    focusDistanceM?: number;
    dofStrength01?: number;
    whipBlur01?: number;
    hudDirty?: boolean;
  }): void {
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
    } = options;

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

    this.material.uniforms.uMode!.value = modeInt;
    this.material.uniforms.uPixelSize!.value = postConfig.pixelSize;
    this.material.uniforms.uOutlineStrength!.value = postConfig.outlineStrength;
    this.material.uniforms.uGrainAmount!.value = postConfig.grainAmount;
    this.material.uniforms.uVignetteAmount!.value = postConfig.vignetteAmount;
    this.material.uniforms.uCameraNear!.value = camera.near;
    this.material.uniforms.uCameraFar!.value = camera.far;
    this.material.uniforms.uFocusDist!.value = Math.max(0.8, focusDistanceM ?? 4.5);
    this.material.uniforms.uDofStrength!.value = Math.max(
      0,
      Math.min(1.35, dofStrength01 ?? 0.85),
    );
    this.material.uniforms.uEnableDepthFx!.value = this.renderTarget.samples > 0 ? 1 : 0;
    this.material.uniforms.uWhipBlur!.value = Math.max(0, Math.min(1, whipBlur01));
    // Quantize timeSec to 1/120s grid so floating representation jitter never shifts grain hash
    this.material.uniforms.uFramePhase!.value = Math.round(timeSec * 120) / 120;

    if (hudDirty) {
      this.hudTexture.needsUpdate = true;
    }

    renderer.setRenderTarget(this.renderTarget);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.clear(true, true, false);
    renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.depthTexture.dispose();
    this.hudTexture.dispose();
    this.quadGeometry.dispose();
    this.material.dispose();
  }
}
