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
uniform sampler2D uHudTex;
uniform vec2 uResolution;
uniform int uMode; // 0=cinema, 1=ink, 2=pixel, 3=whitebox, 4=illustrated-2d
uniform float uPixelSize;
uniform float uOutlineStrength;
uniform float uGrainAmount;
uniform float uVignetteAmount;
uniform float uFramePhase;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float detHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 sampleSoftBloom(sampler2D tex, vec2 uv, vec2 texel, float threshold) {
  vec3 acc = vec3(0.0);
  vec2 offsets[8];
  offsets[0] = vec2(-2.5, -2.5);
  offsets[1] = vec2( 2.5, -2.5);
  offsets[2] = vec2(-2.5,  2.5);
  offsets[3] = vec2( 2.5,  2.5);
  offsets[4] = vec2(-4.8,  0.0);
  offsets[5] = vec2( 4.8,  0.0);
  offsets[6] = vec2( 0.0, -4.8);
  offsets[7] = vec2( 0.0,  4.8);
  for (int i = 0; i < 8; i++) {
    vec3 s = texture2D(tex, clamp(uv + offsets[i] * texel, 0.001, 0.999)).rgb;
    float bright = max(0.0, max(max(s.r, s.g), s.b) - threshold);
    acc += s * bright;
  }
  return acc * 0.145;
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

  // Style 0: Tactical 3D Cinema (template_3d.html optical DOF + warm highlight bloom + filmic S-grade)
  if (uMode == 0) {
    // Peripheral & foreground/horizon optical depth softness keeping center hero stage razor-sharp
    vec2 focalDelta = (vUv - vec2(0.5, 0.54)) * vec2(1.05, 1.25);
    float dofMask = smoothstep(0.42, 0.88, length(focalDelta));
    if (dofMask > 0.015) {
      vec3 blurred = sampleOpticalDiscBlur(uSceneTex, sampleUv, texel * (2.2 * dofMask));
      col = mix(col, blurred, dofMask * 0.48);
    }

    vec3 bloom = sampleSoftBloom(uSceneTex, sampleUv, texel * 1.45, 0.65);
    col += bloom * 0.52;

    // Warm golden highlights + cool slate shadows + gentle filmic S-curve
    float lum = luma(col);
    vec3 warmCoolGrade = mix(vec3(0.97, 0.99, 1.04), vec3(1.03, 1.01, 0.96), smoothstep(0.2, 0.82, lum));
    col *= warmCoolGrade;
    col = mix(col, smoothstep(0.0, 1.0, col), 0.13);
  }

  // Style 1: Ink & Painted Storybook — Multi-channel Sobel sepia ink lines + warm gouache paper stipple
  if (uMode == 1 && uOutlineStrength > 0.01) {
    vec3 tl = texture2D(uSceneTex, sampleUv + vec2(-texel.x,  texel.y)).rgb;
    vec3 l  = texture2D(uSceneTex, sampleUv + vec2(-texel.x,  0.0)).rgb;
    vec3 bl = texture2D(uSceneTex, sampleUv + vec2(-texel.x, -texel.y)).rgb;
    vec3 t  = texture2D(uSceneTex, sampleUv + vec2( 0.0,      texel.y)).rgb;
    vec3 b  = texture2D(uSceneTex, sampleUv + vec2( 0.0,     -texel.y)).rgb;
    vec3 tr = texture2D(uSceneTex, sampleUv + vec2( texel.x,  texel.y)).rgb;
    vec3 r  = texture2D(uSceneTex, sampleUv + vec2( texel.x,  0.0)).rgb;
    vec3 br = texture2D(uSceneTex, sampleUv + vec2( texel.x, -texel.y)).rgb;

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
    vec2 pxStep = texel * max(1.0, uPixelSize);
    float cL = luma(texture2D(uSceneTex, sampleUv - vec2(pxStep.x, 0.0)).rgb);
    float cR = luma(texture2D(uSceneTex, sampleUv + vec2(pxStep.x, 0.0)).rgb);
    float cU = luma(texture2D(uSceneTex, sampleUv + vec2(0.0, pxStep.y)).rgb);
    float cD = luma(texture2D(uSceneTex, sampleUv - vec2(0.0, pxStep.y)).rgb);
    float pxEdge = smoothstep(0.16, 0.36, abs(cR - cL) + abs(cU - cD));

    float tiltBand = smoothstep(0.26, 0.48, abs(vUv.y - 0.52));
    if (tiltBand > 0.02) {
      vec3 blurCol = sampleOpticalDiscBlur(uSceneTex, sampleUv, pxStep * 1.15);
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
    col += sampleSoftBloom(uSceneTex, sampleUv, texel * 1.2, 0.80) * 0.28;
  }

  // Style 4: Multi-Plane Illustrated 2D (template_2d.html paper-cutout contour + watercolor multiply + card DOF)
  if (uMode == 4) {
    vec3 tl = texture2D(uSceneTex, sampleUv + vec2(-texel.x,  texel.y)).rgb;
    vec3 l  = texture2D(uSceneTex, sampleUv + vec2(-texel.x,  0.0)).rgb;
    vec3 bl = texture2D(uSceneTex, sampleUv + vec2(-texel.x, -texel.y)).rgb;
    vec3 t  = texture2D(uSceneTex, sampleUv + vec2( 0.0,      texel.y)).rgb;
    vec3 b  = texture2D(uSceneTex, sampleUv + vec2( 0.0,     -texel.y)).rgb;
    vec3 tr = texture2D(uSceneTex, sampleUv + vec2( texel.x,  texel.y)).rgb;
    vec3 r  = texture2D(uSceneTex, sampleUv + vec2( texel.x,  0.0)).rgb;
    vec3 br = texture2D(uSceneTex, sampleUv + vec2( texel.x, -texel.y)).rgb;

    vec3 gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
    vec3 gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
    float edge = (length(gx) + length(gy)) * uOutlineStrength;
    float penMask = smoothstep(0.64, 1.34, edge);

    // Multi-plane optical DOF blur on foreground lower edge & upper horizon
    float planeDof = smoothstep(0.30, 0.50, abs(vUv.y - 0.53));
    if (planeDof > 0.02) {
      vec3 cardBlur = sampleOpticalDiscBlur(uSceneTex, sampleUv, texel * (2.4 * planeDof));
      col = mix(col, cardBlur, planeDof * 0.45);
    }

    // Cold-press watercolor paper multiply weave + crisp indigo-charcoal pen contour
    vec2 paperCoord = vUv * uResolution * 0.42;
    float paperWeave =
      sin(paperCoord.x * 0.85) * cos(paperCoord.y * 0.85) * 0.012 +
      (detHash(floor(paperCoord)) - 0.5) * 0.022;
    col = clamp(col * vec3(1.02, 1.005, 0.975) + paperWeave, 0.0, 1.0);
    col = mix(col, vec3(0.11, 0.13, 0.19), penMask * 0.84 * (1.0 - planeDof * 0.5));
    col += sampleSoftBloom(uSceneTex, sampleUv, texel * 1.4, 0.74) * 0.34;
  }

  // Elliptical optical lens vignette (template_3d.html smooth periphery falloff)
  vec2 centered = (vUv - 0.5) * vec2(1.06, 0.96);
  float vig = 1.0 - dot(centered, centered) * uVignetteAmount * 1.42;
  col *= clamp(vig, 0.56, 1.0);

  // Overlay-weighted deterministic timestamp-locked film grain (zero Math.random, gentle in deep shadows!)
  if (uGrainAmount > 0.0005) {
    float n = detHash(floor(vUv * uResolution) + vec2(uFramePhase * 13.0, uFramePhase * 7.0)) - 0.5;
    float midtoneWeight = 0.55 + 0.45 * (1.0 - abs(luma(col) * 2.0 - 1.0));
    col += n * uGrainAmount * midtoneWeight;
  }

  // Alpha-composite crisp 2D HUD caption & callout layer on top
  vec4 hud = texture2D(uHudTex, vUv);
  col = mix(col, hud.rgb, hud.a);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export class StylePostProcessor {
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
    samples = 4,
  ) {
    this.renderTarget = new THREE.WebGLRenderTarget(widthPx, heightPx, {
      depthBuffer: true,
      stencilBuffer: false,
      samples,
    });
    this.hudWidth = hudCanvas.width;
    this.hudHeight = hudCanvas.height;
    this.hudTexture = this.createHudTexture();

    this.material = new THREE.ShaderMaterial({
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSceneTex: { value: this.renderTarget.texture },
        uHudTex: { value: this.hudTexture },
        uResolution: { value: new THREE.Vector2(widthPx, heightPx) },
        uMode: { value: 0 },
        uPixelSize: { value: 1 },
        uOutlineStrength: { value: 0 },
        uGrainAmount: { value: 0.025 },
        uVignetteAmount: { value: 0.25 },
        uFramePhase: { value: 0 },
      },
    });

    const quad = new THREE.Mesh(this.quadGeometry, this.material);
    this.quadScene.add(quad);
  }

  private createHudTexture(): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.hudCanvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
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
    if (this.renderTarget.samples === samples) return;
    const w = this.renderTarget.width;
    const h = this.renderTarget.height;
    this.renderTarget.dispose();
    this.renderTarget = new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: true,
      stencilBuffer: false,
      samples,
    });
    this.material.uniforms.uSceneTex!.value = this.renderTarget.texture;
  }

  render(options: {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    postConfig: PostPassConfig;
    timeSec: number;
    hudDirty?: boolean;
  }): void {
    const { renderer, scene, camera, postConfig, timeSec, hudDirty = true } = options;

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
    this.hudTexture.dispose();
    this.quadGeometry.dispose();
    this.material.dispose();
  }
}
