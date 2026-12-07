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
uniform int uMode; // 0=cinema, 1=ink, 2=pixel, 3=whitebox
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

void main() {
  vec2 sampleUv = vUv;

  // Pixel quantization mode (Style 3: pixel-diorama)
  if (uMode == 2 && uPixelSize > 1.0) {
    vec2 grid = uResolution / uPixelSize;
    sampleUv = (floor(vUv * grid) + 0.5) / grid;
  }

  vec4 sceneCol = texture2D(uSceneTex, sampleUv);
  vec3 col = sceneCol.rgb;

  // Ink Sobel edge outline + warm paper tint (Style 2: ink-storybook)
  if (uMode == 1 && uOutlineStrength > 0.01) {
    vec2 texel = 1.0 / uResolution;
    float tl = luma(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  texel.y)).rgb);
    float l  = luma(texture2D(uSceneTex, sampleUv + vec2(-texel.x,  0.0)).rgb);
    float bl = luma(texture2D(uSceneTex, sampleUv + vec2(-texel.x, -texel.y)).rgb);
    float t  = luma(texture2D(uSceneTex, sampleUv + vec2( 0.0,      texel.y)).rgb);
    float b  = luma(texture2D(uSceneTex, sampleUv + vec2( 0.0,     -texel.y)).rgb);
    float tr = luma(texture2D(uSceneTex, sampleUv + vec2( texel.x,  texel.y)).rgb);
    float r  = luma(texture2D(uSceneTex, sampleUv + vec2( texel.x,  0.0)).rgb);
    float br = luma(texture2D(uSceneTex, sampleUv + vec2( texel.x, -texel.y)).rgb);

    float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
    float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
    float edge = clamp(sqrt(gx * gx + gy * gy) * 2.4 * uOutlineStrength, 0.0, 1.0);
    float inkMask = smoothstep(0.18, 0.52, edge);
    col = mix(col, vec3(0.11, 0.08, 0.07), inkMask * 0.88);
  }

  // Palette step quantization for pixel-diorama
  if (uMode == 2) {
    col = floor(col * 20.0 + 0.5) / 20.0;
  }

  // Deterministic vignette
  vec2 centered = vUv - 0.5;
  float vig = 1.0 - dot(centered, centered) * uVignetteAmount * 1.65;
  col *= clamp(vig, 0.45, 1.0);

  // Deterministic timestamp-locked film grain (zero Math.random!)
  if (uGrainAmount > 0.0005) {
    float n = detHash(floor(vUv * uResolution) + vec2(uFramePhase * 13.0, uFramePhase * 7.0)) - 0.5;
    col += n * uGrainAmount;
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
