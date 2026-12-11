import type { EnvironmentSpec, LightPlan } from "@mehan-studio/schema";
import * as THREE from "three";
import { type DisposablePool, statelessRand01 } from "../math/DeterministicRng.js";

export interface InfiniteHorizonDomeOptions {
  builder: EnvironmentSpec["builder"];
  lightMood: EnvironmentSpec["lightMood"];
  timeOfDay01: number;
  seed: number;
  pool: DisposablePool;
  /** Derived light plan: when it carries a sky palette, it replaces the mood palette. */
  plan?: LightPlan;
}

interface HorizonPalette {
  zenithHex: number;
  midSkyHex: number;
  horizonHex: number;
  groundFarHex: number;
  ridgeFarHex: number;
  ridgeNearHex: number;
  sunColorHex: number;
  cloudTintHex: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  skyIntensity: number;
  fogDensity: number;
  showMountains: boolean;
  showClouds: boolean;
}

function resolveHorizonPalette(
  builder: EnvironmentSpec["builder"],
  mood: EnvironmentSpec["lightMood"],
  timeOfDay01: number,
): HorizonPalette {
  const isCoastal = builder === "coastal_water";
  const isDesert = builder === "planet_surface";
  const isInterior = builder === "interior_room";
  const showMountains = !isCoastal;

  let sunElev = 32;
  let sunAzim = 112;
  let zenithHex = 0x2b74d8;
  let midSkyHex = 0x6cb8f4;
  let horizonHex = 0xdceefa;
  let groundFarHex = isCoastal ? 0x3b7da8 : isDesert ? 0xc7a77a : 0x7ca676;
  let ridgeFarHex = isDesert ? 0xb4967b : 0x82a7c9;
  let ridgeNearHex = isDesert ? 0xa3805e : 0x5c8570;
  let sunColorHex = 0xfff5db;
  let cloudTintHex = 0xffffff;
  let skyIntensity = 1.48;
  let fogDensity = isInterior ? 0.0025 : 0.0052;

  if (mood === "golden_hour") {
    sunElev = 10 + (1 - Math.abs(timeOfDay01 - 0.72) * 2.5) * 6;
    sunAzim = 138;
    zenithHex = 0x2d589e;
    midSkyHex = 0xdc9368;
    horizonHex = 0xfce0b2;
    groundFarHex = isCoastal ? 0x385e82 : 0x9e8c5e;
    ridgeFarHex = 0xb58576;
    ridgeNearHex = 0x736350;
    sunColorHex = 0xffcf82;
    cloudTintHex = 0xffe4be;
    skyIntensity = 1.42;
    fogDensity = 0.0058;
  } else if (mood === "practical_night" || mood === "tense_lab") {
    sunElev = 24;
    sunAzim = 128;
    zenithHex = 0x0a1630;
    midSkyHex = 0x172b52;
    horizonHex = 0x2c4268;
    groundFarHex = 0x1a263a;
    ridgeFarHex = 0x1d3152;
    ridgeNearHex = 0x142238;
    sunColorHex = 0xcfe2ff;
    cloudTintHex = 0x526b91;
    skyIntensity = 0.92;
    fogDensity = 0.0068;
  } else if (mood === "foggy_blue") {
    sunElev = 22;
    sunAzim = 104;
    zenithHex = 0x6288ae;
    midSkyHex = 0xa1bfd6;
    horizonHex = 0xd6e6f2;
    groundFarHex = 0x6f8b88;
    ridgeFarHex = 0x90aec4;
    ridgeNearHex = 0x6d8e94;
    sunColorHex = 0xedf6ff;
    cloudTintHex = 0xe9f2f9;
    skyIntensity = 1.32;
    fogDensity = 0.0082;
  } else {
    // Vibrant reference-short clear storybook daylight
    sunElev = 32 + Math.sin(Math.max(0.15, Math.min(0.85, timeOfDay01)) * Math.PI) * 14;
    sunAzim = 114;
    zenithHex = 0x2a76dc;
    midSkyHex = 0x70bff7;
    horizonHex = 0xdef0fc;
    groundFarHex = isCoastal ? 0x3a7ca8 : isDesert ? 0xcba879 : 0x7ea874;
    ridgeFarHex = isDesert ? 0xb89c7f : 0x88add0;
    ridgeNearHex = isDesert ? 0xa48461 : 0x5d8d6c;
    sunColorHex = 0xfff8e2;
    cloudTintHex = 0xffffff;
    skyIntensity = 1.5;
    fogDensity = isInterior ? 0.0022 : 0.0046;
  }

  return {
    zenithHex,
    midSkyHex,
    horizonHex,
    groundFarHex,
    ridgeFarHex,
    ridgeNearHex,
    sunColorHex,
    cloudTintHex,
    sunElevationDeg: sunElev,
    sunAzimuthDeg: sunAzim,
    skyIntensity,
    fogDensity,
    showMountains,
    showClouds: mood !== "tense_lab",
  };
}

function paletteFromPlan(plan: LightPlan, builder: EnvironmentSpec["builder"]): HorizonPalette {
  const sky = plan.sky!;
  const hex = (h: string) => Number.parseInt(h.slice(1), 16);
  return {
    zenithHex: hex(sky.zenithHex),
    midSkyHex: hex(sky.midHex),
    horizonHex: hex(sky.horizonHex),
    groundFarHex: hex(sky.groundHex),
    ridgeFarHex: hex(sky.ridgeFarHex),
    ridgeNearHex: hex(sky.ridgeNearHex),
    sunColorHex: hex(sky.sunHex),
    cloudTintHex: hex(sky.cloudHex),
    sunElevationDeg: plan.sunElevationDeg,
    sunAzimuthDeg: plan.sunAzimuthDeg,
    skyIntensity: sky.intensity,
    fogDensity: plan.fogDensity ?? 0.005,
    showMountains: builder !== "coastal_water",
    showClouds: sky.clouds,
  };
}

const HORIZON_DOME_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HORIZON_DOME_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundFarColor;
uniform vec3 uRidgeFarColor;
uniform vec3 uRidgeNearColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSkyIntensity;
uniform float uShowMountains;
uniform float uTimeSec;

varying vec3 vWorldDir;

float ridgeHeight(float az, float seedShift, float amp) {
  float h =
    sin(az * 3.0 + seedShift) * 0.42 +
    sin(az * 7.0 - seedShift * 1.37) * 0.28 +
    sin(az * 13.0 + seedShift * 0.63) * 0.17 +
    sin(az * 23.0 - seedShift * 2.11) * 0.08 +
    cos(az * 5.0 + seedShift * 0.85) * 0.15;
  return (h * 0.5 + 0.52) * amp;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float y = dir.y;
  float az = atan(dir.z, dir.x);

  // 1. Upper sky dome gradient (horizon -> midSky -> rich zenith)
  float tMid = smoothstep(0.0, 0.24, max(0.0, y));
  float tZen = smoothstep(0.16, 0.78, max(0.0, y));
  vec3 skyCol = mix(uHorizonColor, uMidSkyColor, tMid);
  skyCol = mix(skyCol, uZenithColor, tZen);

  // 2. Soft Mie sun halo & solar disc (keeps reference-short bright sunny warmth)
  float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
  float sunHalo = pow(sunDot, 7.0) * 0.26 + pow(sunDot, 42.0) * 0.42;
  float sunDisc = smoothstep(0.9984, 0.9994, sunDot) * 1.15;
  skyCol += uSunColor * (sunHalo + sunDisc) * smoothstep(-0.08, 0.06, y);

  // 3. Soft high-altitude cirrus streaks in sky
  if (y > 0.06) {
    vec2 skyUv = dir.xz / (y + 0.18) * 1.45 + vec2(uTimeSec * 0.008, uTimeSec * 0.003);
    float wisp =
      sin(skyUv.x * 1.7 + sin(skyUv.y * 1.3)) * 0.5 +
      cos(skyUv.y * 2.1 - skyUv.x * 0.9) * 0.5;
    float cirrusMask = smoothstep(0.45, 0.92, wisp) * smoothstep(0.06, 0.22, y) * (1.0 - smoothstep(0.55, 0.9, y));
    skyCol = mix(skyCol, mix(uHorizonColor, vec3(1.0), 0.55), cirrusMask * 0.16);
  }

  // 4. Lower hemisphere (ZERO BLACK VOID EVER!) -> blends smoothly from horizon mist to distant valley floor
  if (y < 0.0) {
    float tDown = smoothstep(0.0, -0.34, y);
    skyCol = mix(uHorizonColor, uGroundFarColor, tDown);
  }

  // 5. Layered 360-degree distant alpine & foothill silhouettes seamlessly nested in horizon mist
  if (uShowMountains > 0.5 && y > -0.04 && y < 0.22) {
    float farH = 0.025 + ridgeHeight(az, 1.4, 0.095);
    float farMask = 1.0 - smoothstep(farH - 0.004, farH + 0.004, y);
    float farHorizonBlend = smoothstep(-0.015, farH, y);
    vec3 farRidge = mix(uHorizonColor, uRidgeFarColor, 0.42 + farHorizonBlend * 0.48);
    skyCol = mix(skyCol, farRidge, farMask * smoothstep(-0.035, 0.006, y));

    float nearH = 0.008 + ridgeHeight(az + 0.72, 4.1, 0.056);
    float nearMask = 1.0 - smoothstep(nearH - 0.003, nearH + 0.003, y);
    vec3 nearRidge = mix(uHorizonColor, uRidgeNearColor, 0.52 + smoothstep(0.0, nearH, y) * 0.42);
    skyCol = mix(skyCol, nearRidge, nearMask * smoothstep(-0.025, 0.005, y));
  }

  // 6. Soft horizon haze belt to dissolve ground-plane edges invisibly
  float hazeBand = exp(-abs(y) * 19.0);
  skyCol = mix(skyCol, uHorizonColor, hazeBand * 0.58);

  gl_FragColor = vec4(skyCol * uSkyIntensity, 1.0);
}
`;

export class InfiniteHorizonDome {
  readonly root = new THREE.Group();
  readonly matchingFog: THREE.FogExp2;
  private readonly domeMesh: THREE.Mesh;
  private readonly domeMaterial: THREE.ShaderMaterial;
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudBaseSpeedRad = 0.0055;

  constructor(options: InfiniteHorizonDomeOptions) {
    const palette = options.plan?.sky
      ? paletteFromPlan(options.plan, options.builder)
      : resolveHorizonPalette(options.builder, options.lightMood, options.timeOfDay01);

    const elevRad = THREE.MathUtils.degToRad(palette.sunElevationDeg);
    const azimRad = THREE.MathUtils.degToRad(palette.sunAzimuthDeg);
    const sunDir = new THREE.Vector3(
      Math.cos(elevRad) * Math.sin(azimRad),
      Math.sin(elevRad),
      Math.cos(elevRad) * Math.cos(azimRad),
    ).normalize();

    this.root.name = "infinite-horizon-dome";

    const domeGeo = options.pool.track(new THREE.SphereGeometry(520, 36, 24));
    this.domeMaterial = options.pool.track(
      new THREE.ShaderMaterial({
        vertexShader: HORIZON_DOME_VERT,
        fragmentShader: HORIZON_DOME_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
        uniforms: {
          uZenithColor: { value: new THREE.Color(palette.zenithHex) },
          uMidSkyColor: { value: new THREE.Color(palette.midSkyHex) },
          uHorizonColor: { value: new THREE.Color(palette.horizonHex) },
          uGroundFarColor: { value: new THREE.Color(palette.groundFarHex) },
          uRidgeFarColor: { value: new THREE.Color(palette.ridgeFarHex) },
          uRidgeNearColor: { value: new THREE.Color(palette.ridgeNearHex) },
          uSunColor: { value: new THREE.Color(palette.sunColorHex) },
          uSunDir: { value: sunDir },
          uSkyIntensity: { value: palette.skyIntensity },
          uShowMountains: { value: palette.showMountains ? 1.0 : 0.0 },
          uTimeSec: { value: 0 },
        },
      }),
    );

    this.domeMesh = new THREE.Mesh(domeGeo, this.domeMaterial);
    this.domeMesh.renderOrder = -20;
    this.domeMesh.frustumCulled = false;
    this.root.add(this.domeMesh);

    // Synchronized exponential horizon fog matching the dome's horizon luminance
    const fogColor = new THREE.Color(palette.horizonHex);
    this.matchingFog = new THREE.FogExp2(fogColor.getHex(), palette.fogDensity);

    // Stylized reference-short drifting 3D fluffy cloud ring (single InstancedMesh, < 0.1ms GPU cost)
    const dimClouds = options.plan?.sky ? options.plan.sky.intensity < 1 : options.lightMood === "practical_night";
    if (palette.showClouds) {
      let rngIdx = 1;
      const nextRand = (): number => statelessRand01(options.seed ^ 0x51c10d, "cloud", rngIdx++);
      const puffGeo = options.pool.track(new THREE.IcosahedronGeometry(1.0, 2));
      const cloudMat = options.pool.track(
        new THREE.MeshLambertMaterial({
          color: palette.cloudTintHex,
          emissive: new THREE.Color(palette.cloudTintHex),
          emissiveIntensity: dimClouds ? 0.18 : 0.52,
          fog: false,
          transparent: true,
          opacity: dimClouds ? 0.42 : 0.92,
          depthWrite: false,
        }),
      );

      const cloudCount = 20;
      const puffsPerCloud = 5;
      const inst = new THREE.InstancedMesh(puffGeo, cloudMat, cloudCount * puffsPerCloud);
      inst.renderOrder = -12;
      inst.frustumCulled = false;
      const dummy = new THREE.Object3D();
      let idx = 0;

      for (let c = 0; c < cloudCount; c += 1) {
        const angle = (c / cloudCount) * Math.PI * 2 + (nextRand() - 0.5) * 0.22;
        const dist = 165 + nextRand() * 145;
        const elev = 34 + nextRand() * 44;
        const baseScale = 6.5 + nextRand() * 7.5;
        const cx = Math.cos(angle) * dist;
        const cz = Math.sin(angle) * dist;
        const tangentX = -Math.sin(angle);
        const tangentZ = Math.cos(angle);

        for (let p = 0; p < puffsPerCloud; p += 1) {
          const offsetT = (p - 2) * baseScale * 0.72 + (nextRand() - 0.5) * baseScale * 0.25;
          const archY = (1 - Math.abs(p - 2) * 0.34) * baseScale * 0.42;
          const rScale = baseScale * (0.68 + (1 - Math.abs(p - 2) * 0.24) * 0.48);
          dummy.position.set(
            cx + tangentX * offsetT,
            elev + archY,
            cz + tangentZ * offsetT,
          );
          dummy.scale.set(rScale * 1.25, rScale * 0.62, rScale * 0.88);
          dummy.rotation.set(0, -angle, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          idx += 1;
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      this.cloudGroup.add(inst);
      this.root.add(this.cloudGroup);
    }
  }

  /**
   * Lock dome sphere & cloud ring to camera world position every frame so the
   * camera can NEVER fly outside the horizon or expose black void.
   */
  syncToCamera(cameraPos: THREE.Vector3, timeSec: number): void {
    this.root.position.copy(cameraPos);
    // Keep clouds floating at world-relative altitude while tracking horizontal camera movement
    this.cloudGroup.position.set(0, -cameraPos.y * 0.55, 0);
    this.cloudGroup.rotation.y = timeSec * this.cloudBaseSpeedRad;
    this.domeMaterial.uniforms.uTimeSec!.value = timeSec;
  }
}
