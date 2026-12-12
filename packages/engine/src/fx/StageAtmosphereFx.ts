import type { SceneDocumentV1 } from "@mehan-studio/schema";
import * as THREE from "three";
import { easeDirector } from "../math/AnimationDirectorKinematics.js";
import type { DisposablePool } from "../math/DeterministicRng.js";
import type { SolvedSceneLayout } from "../placement/SocketSolver.js";

/**
 * Fades particles out as they approach the lens. A speck a few centimetres from the camera
 * would otherwise fill the frame as a big soft blob (worse once depth of field blurs it).
 * Points between `startM` and `endM` from the camera fade in; nearer ones are invisible.
 */
export function withNearCameraFade<T extends THREE.PointsMaterial>(material: T, startM = 0.6, endM = 1.8): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying float vNearFade;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n  vNearFade = smoothstep(${startM.toFixed(3)}, ${endM.toFixed(3)}, -mvPosition.z);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vNearFade;\nvoid main() {")
      .replace("#include <alphatest_fragment>", "diffuseColor.a *= vNearFade;\n  #include <alphatest_fragment>");
  };
  material.customProgramCacheKey = () => `near-fade-${startM}-${endM}`;
  return material;
}

let sharedSoftDotTex: THREE.DataTexture | null = null;
let sharedPropShadowTex: THREE.DataTexture | null = null;

function getSharedSoftDotTexture(): THREE.DataTexture {
  if (sharedSoftDotTex) return sharedSoftDotTex;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = (x / (size - 1)) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const alpha = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.0);
      const o = (y * size + x) * 4;
      data[o] = 255;
      data[o + 1] = 250;
      data[o + 2] = 235;
      data[o + 3] = Math.round(alpha * 235);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedSoftDotTex = tex;
  return tex;
}

function getSharedPropContactShadowTexture(): THREE.DataTexture {
  if (sharedPropShadowTex) return sharedPropShadowTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = (x / (size - 1)) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const alpha = r2 >= 1 ? 0 : Math.pow(1 - r2, 1.9);
      const o = (y * size + x) * 4;
      data[o] = 14;
      data[o + 1] = 19;
      data[o + 2] = 30;
      data[o + 3] = Math.round(alpha * 124);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedPropShadowTex = tex;
  return tex;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface MoteBaseSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  freqX: number;
  freqY: number;
  phase: number;
  driftY: number;
}

interface RainDropSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  speedY: number;
  streakLen: number;
}

interface RainSplashSpec {
  mesh: THREE.Mesh;
  phase: number;
  period: number;
  maxScale: number;
}

interface WeatherFlakeSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  /** Sideways wind speed (m/s): blizzard snow crosses the frame. */
  driftX: number;
}

interface DriftingHaze {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  speed: number;
  phase: number;
}

/** Brightness of a lightning flash at `t` (0 none, 1 full): one strike every few seconds, two pulses each. */
export function lightningFlashAt(t: number, seed: number): number {
  const period = 4.6;
  const k = Math.floor(t / period);
  const h = Math.abs(Math.sin(k * 12.9898 + seed * 0.001) * 43758.5453) % 1;
  const strike = k * period + 0.6 + h * (period - 1.4);
  const dt = t - strike;
  if (dt < 0 || dt > 0.5) return 0;
  const p1 = Math.exp(-(((dt - 0.03) / 0.035) ** 2));
  const p2 = Math.exp(-(((dt - 0.2) / 0.05) ** 2)) * 0.7;
  return Math.max(p1, p2);
}

const CAUSTICS_VERT = /* glsl */ `
varying vec2 vXZ;
varying float vR;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vXZ = w.xz;
  vR = length(position.xy);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const CAUSTICS_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uRadius;
varying vec2 vXZ;
varying float vR;
float caustic(vec2 p, float t) {
  float v = sin(p.x * 1.7 + t * 0.9 + sin(p.y * 1.3 + t * 0.6) * 1.6);
  v += sin(p.y * 2.1 - t * 0.7 + sin(p.x * 1.1 - t * 0.5) * 1.8);
  v += sin((p.x + p.y) * 1.3 + t * 0.8);
  return pow(1.0 - abs(v) / 3.0, 7.0);
}
void main() {
  float c = caustic(vXZ * 1.2, uTime) * 0.7 + caustic(vXZ * 0.55 + 3.1, uTime * 0.8) * 0.5;
  float edge = 1.0 - smoothstep(uRadius * 0.6, uRadius, vR);
  gl_FragColor = vec4(uColor * c * edge, 1.0);
}
`;

interface LandingBurstBinding {
  group: THREE.Group;
  impactSec: number;
  radius: number;
  puffs: Array<{ mesh: THREE.Mesh; angle: number; lift: number; size: number }>;
}

type ResolvedWeatherKind =
  | "rain"
  | "storm"
  | "snow"
  | "blizzard"
  | "embers"
  | "fireflies"
  | "autumn_leaves"
  | "fog"
  | "heat"
  | "overcast"
  | "underwater"
  | "space"
  | "motes";

function resolveWeatherKind(actEnvironment: SceneDocumentV1["environment"]): ResolvedWeatherKind {
  const schemaWeather = String(
    actEnvironment.weather ?? actEnvironment.worldKit?.weather ?? actEnvironment.params?.weather ?? "",
  ).toLowerCase();
  // The medium decides first: under water it is bubbles, in space there is no air at all.
  if (actEnvironment.builder === "underwater_reef") return "underwater";
  if (actEnvironment.builder === "space_void") return "space";
  if (schemaWeather === "storm") return "storm";
  if (schemaWeather === "blizzard") return "blizzard";
  if (schemaWeather === "fog") return "fog";
  if (schemaWeather === "heat") return "heat";
  if (schemaWeather === "overcast") return "overcast";
  if (schemaWeather === "rain" || schemaWeather === "drizzle_rain") {
    return "rain";
  }
  if (schemaWeather === "autumn_leaves" || schemaWeather === "leaves") return "autumn_leaves";
  if (schemaWeather === "snow" || schemaWeather === "mist") return "snow";
  if (schemaWeather === "embers" || schemaWeather === "sparks") return "embers";
  if (schemaWeather === "fireflies" || schemaWeather === "night") return "fireflies";
  if (schemaWeather === "none" || schemaWeather === "clear") return "motes";

  if (actEnvironment.lightMood === "overcast_storm") return "rain";
  if (actEnvironment.lightMood === "foggy_blue") return "snow";
  if (actEnvironment.lightMood === "ember") return "embers";
  if (actEnvironment.lightMood === "practical_night" || actEnvironment.lightMood === "dusk") {
    return "fireflies";
  }
  return "motes";
}

/**
 * Stateless, 100% out-of-order seek deterministic stage atmosphere & weather VFX (`cueEffects` + `cueLight`):
 * 1) `140` drifting sunlit air motes / sea spray specks (`THREE.Points` additive soft dots)
 * 2) Mood-aware deterministic weather particles:
 *    - `overcast_storm`: slanted 3D rain streaks (`LineSegments`) + expanding ground splash rings
 *    - `foggy_blue`: drifting snow & mist crystals
 *    - `ember`: rising warm glowing embers with helical thermal drift
 *    - `practical_night` / `dusk`: hovering warm bioluminescent fireflies
 * 3) Grounded soft radial contact shadow discs under all floor props (`0` pasted-looking props!)
 * 4) Radial dust / water-spray landing bursts triggered deterministically when `clay_drop` entities hit floor!
 *
 * Every `BufferGeometry` and `Material` is registered in `pool` so hot StylePack swaps leak `0` resources.
 */
export class StageAtmosphereFx {
  readonly root = new THREE.Group();
  private readonly motePositions: Float32Array;
  private readonly moteGeometry: THREE.BufferGeometry;
  private readonly moteSpecs: MoteBaseSpec[] = [];
  private readonly weatherKind: ResolvedWeatherKind;
  private readonly rainPositions: Float32Array | null = null;
  private readonly rainGeometry: THREE.BufferGeometry | null = null;
  private readonly rainSpecs: RainDropSpec[] = [];
  private readonly rainSplashes: RainSplashSpec[] = [];
  private readonly weatherPositions: Float32Array | null = null;
  private readonly weatherGeometry: THREE.BufferGeometry | null = null;
  private readonly weatherSpecs: WeatherFlakeSpec[] = [];
  private readonly fireflyMaterial: THREE.PointsMaterial | null = null;
  private readonly landingBursts: LandingBurstBinding[] = [];
  private readonly rainSlant: number = -0.055;
  private readonly rainLean: number = 0.45;
  private readonly lightning: { light: THREE.DirectionalLight; bolt: THREE.Line; seed: number } | null = null;
  private readonly haze: DriftingHaze[] = [];
  private readonly causticsMaterial: THREE.ShaderMaterial | null = null;

  constructor(options: {
    scene: SceneDocumentV1;
    layout: SolvedSceneLayout;
    pool: DisposablePool;
    actEnvironment?: SceneDocumentV1["environment"];
    actProps?: readonly SceneDocumentV1["props"][number][];
    enableClayDropBursts?: boolean;
    seedSalt?: number;
  }) {
    const {
      scene,
      layout,
      pool,
      actEnvironment = scene.environment,
      actProps = scene.props,
      enableClayDropBursts = scene.introTransition === "clay_drop",
      seedSalt = 0,
    } = options;
    this.root.name = "stage-atmosphere-fx";
    const rng = createMulberry32(((scene.seed + seedSalt * 7919) ^ 0x4b1d9f37) >>> 0);

    // 1. 140 Living Air Motes catching the key light (`template_3d.html:224-242` parity)
    const preKind = scene.styleId === "whitebox-lab" ? "motes" : resolveWeatherKind(actEnvironment);
    const moteCount =
      preKind === "space" || preKind === "underwater" || preKind === "blizzard"
        ? 0
        : scene.styleId === "whitebox-lab" || preKind === "overcast"
          ? 60
          : 140;
    this.motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      const spec: MoteBaseSpec = {
        baseX: (rng() - 0.5) * 7.4,
        baseY: 0.18 + rng() * 3.35,
        baseZ: -3.3 + rng() * 5.6,
        freqX: 0.25 + rng() * 0.45,
        freqY: 0.2 + rng() * 0.35,
        phase: rng() * Math.PI * 2,
        driftY: 0.045 + rng() * 0.075,
      };
      this.moteSpecs.push(spec);
      this.motePositions[i * 3] = spec.baseX;
      this.motePositions[i * 3 + 1] = spec.baseY;
      this.motePositions[i * 3 + 2] = spec.baseZ;
    }

    this.moteGeometry = pool.track(new THREE.BufferGeometry());
    this.moteGeometry.setAttribute("position", new THREE.BufferAttribute(this.motePositions, 3));

    const moteColor =
      actEnvironment.builder === "coastal_water"
        ? 0xe0f2fe
        : actEnvironment.lightMood === "tense_lab"
          ? 0xfef3c7
          : 0xfff7ed;
    const isInkOrIllust =
      scene.styleId === "illustrated-2d" || scene.styleId === "ink-storybook";
    const moteMat = pool.track(
      withNearCameraFade(new THREE.PointsMaterial({
        color: moteColor,
        map: getSharedSoftDotTexture(),
        size: scene.styleId === "pixel-diorama" ? 0.065 : isInkOrIllust ? 0.036 : 0.052,
        transparent: true,
        opacity:
          scene.styleId === "whitebox-lab" ? 0.22 : isInkOrIllust ? 0.22 : 0.54,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      })),
    );
    const points = new THREE.Points(this.moteGeometry, moteMat);
    points.frustumCulled = false;
    this.root.add(points);

    // 1b. Stateless Mood-Driven Weather Particles (`rain`, `snow`, `embers`, `fireflies`)
    this.weatherKind = preKind;

    if (this.weatherKind === "rain" || this.weatherKind === "storm") {
      const storm = this.weatherKind === "storm";
      const dropCount = storm ? 780 : 340;
      if (storm) {
        this.rainSlant = -0.42;
        this.rainLean = 1.6;
      }
      const rainPos = new Float32Array(dropCount * 6);
      for (let i = 0; i < dropCount; i += 1) {
        const spec: RainDropSpec = {
          baseX: (rng() - 0.5) * 28.0,
          baseY: rng() * 11.5,
          baseZ: (rng() - 0.5) * 34.0,
          speedY: storm ? 12 + rng() * 5 : 8.6 + rng() * 3.8,
          streakLen: storm ? 0.5 + rng() * 0.35 : 0.34 + rng() * 0.24,
        };
        this.rainSpecs.push(spec);
      }
      const rainGeo = pool.track(new THREE.BufferGeometry());
      rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
      const rainMat = pool.track(
        new THREE.LineBasicMaterial({
          color: 0xdbeafe,
          transparent: true,
          opacity: isInkOrIllust ? 0.34 : 0.48,
          depthWrite: false,
        }),
      );
      const rainLines = new THREE.LineSegments(rainGeo, rainMat);
      rainLines.frustumCulled = false;
      this.root.add(rainLines);
      this.rainPositions = rainPos;
      this.rainGeometry = rainGeo;

      const ringGeo = pool.track(new THREE.RingGeometry(0.035, 0.052, 16));
      const ringMat = pool.track(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      for (let s = 0; s < (storm ? 48 : 28); s += 1) {
        const mesh = new THREE.Mesh(ringGeo, ringMat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.position.set((rng() - 0.5) * 8.4, 0.014, -3.2 + rng() * 6.4);
        this.root.add(mesh);
        this.rainSplashes.push({
          mesh,
          phase: rng(),
          period: 0.42 + rng() * 0.38,
          maxScale: 0.9 + rng() * 1.15,
        });
      }
      if (storm) {
        // Lightning: a cold light that floods the set for a moment, and the bolt far away.
        const light = new THREE.DirectionalLight(0xdfe8ff, 0);
        light.position.set(-18, 40, -30);
        this.root.add(light);
        const pts: THREE.Vector3[] = [];
        let bx = -14 + rng() * 10;
        for (let y = 46; y >= 0; y -= 4.6) {
          pts.push(new THREE.Vector3(bx, y, -70));
          bx += (rng() - 0.5) * 5;
        }
        const boltGeo = pool.track(new THREE.BufferGeometry().setFromPoints(pts));
        const bolt = new THREE.Line(boltGeo, pool.track(new THREE.LineBasicMaterial({ color: 0xf8fbff, transparent: true, opacity: 0.95, fog: false })));
        bolt.visible = false;
        bolt.frustumCulled = false;
        this.root.add(bolt);
        this.lightning = { light, bolt, seed: scene.seed + seedSalt };
      }
    } else if (
      this.weatherKind === "snow" ||
      this.weatherKind === "blizzard" ||
      this.weatherKind === "heat" ||
      this.weatherKind === "underwater" ||
      this.weatherKind === "embers" ||
      this.weatherKind === "fireflies" ||
      this.weatherKind === "autumn_leaves"
    ) {
      const k = this.weatherKind;
      const count =
        k === "blizzard"
          ? 700
          : k === "underwater"
            ? 240
            : k === "heat"
              ? 170
              : this.weatherKind === "snow"
          ? 190
          : this.weatherKind === "autumn_leaves"
            ? 140
            : this.weatherKind === "embers"
              ? 150
              : 76;
      const wPos = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const spec: WeatherFlakeSpec = {
          baseX: (rng() - 0.5) * (this.weatherKind === "fireflies" ? 7.6 : 22.0),
          baseY:
            this.weatherKind === "fireflies"
              ? 0.32 + rng() * 2.55
              : rng() * (k === "snow" || k === "blizzard" || k === "underwater" || k === "autumn_leaves" ? 7.5 : 4.2),
          baseZ: (rng() - 0.5) * 26.0,
          driftX: k === "blizzard" ? 3.6 + rng() * 2.8 : 0,
          speedY:
            k === "blizzard"
              ? -(1.1 + rng() * 1.1)
              : k === "underwater"
                ? 0.8 + rng() * 0.9
                : k === "heat"
                  ? 0.12 + rng() * 0.22
                  : this.weatherKind === "snow"
              ? -(0.48 + rng() * 0.48)
              : this.weatherKind === "autumn_leaves"
                ? -(0.62 + rng() * 0.55)
                : this.weatherKind === "embers"
                  ? 0.58 + rng() * 0.82
                  : 0.06 + rng() * 0.09,
          swayAmp:
            k === "blizzard" || k === "underwater"
              ? 0.12 + rng() * 0.16
              : k === "heat"
                ? 0.3 + rng() * 0.3
                : this.weatherKind === "autumn_leaves"
              ? 0.65 + rng() * 0.6
              : this.weatherKind === "snow"
                ? 0.28 + rng() * 0.32
                : this.weatherKind === "embers"
                  ? 0.16 + rng() * 0.24
                  : 0.22 + rng() * 0.34,
          swayFreq: 0.55 + rng() * 1.25,
          phase: rng() * Math.PI * 2,
        };
        this.weatherSpecs.push(spec);
        wPos[i * 3] = spec.baseX;
        wPos[i * 3 + 1] = spec.baseY;
        wPos[i * 3 + 2] = spec.baseZ;
      }
      const wGeo = pool.track(new THREE.BufferGeometry());
      wGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3));
      const wColor =
        k === "blizzard"
          ? 0xf1f5f9
          : k === "underwater"
            ? 0xe0fbff
            : k === "heat"
              ? 0xffe2b0
              : this.weatherKind === "snow"
          ? 0xe0f2fe
          : this.weatherKind === "autumn_leaves"
            ? 0xd97706
            : this.weatherKind === "embers"
              ? 0xff8a1e
              : 0xfde047;
      const wSize =
        k === "blizzard"
          ? 0.085
          : k === "underwater"
            ? 0.075
            : k === "heat"
              ? 0.045
              : this.weatherKind === "autumn_leaves"
          ? 0.13
          : this.weatherKind === "snow"
            ? 0.072
            : this.weatherKind === "embers"
              ? 0.068
              : 0.095;
      const wOpacity =
        k === "blizzard"
          ? 0.8
          : k === "underwater"
            ? 0.7
            : k === "heat"
              ? 0.42
              : this.weatherKind === "autumn_leaves"
          ? 0.88
          : this.weatherKind === "snow"
            ? 0.68
            : this.weatherKind === "embers"
              ? 0.84
              : 0.78;
      const wMat = pool.track(
        withNearCameraFade(new THREE.PointsMaterial({
          color: wColor,
          map: getSharedSoftDotTexture(),
          size: wSize,
          transparent: true,
          opacity: wOpacity,
          depthWrite: false,
          blending:
            this.weatherKind === "autumn_leaves" ? THREE.NormalBlending : THREE.AdditiveBlending,
          sizeAttenuation: true,
        })),
      );
      if (this.weatherKind === "fireflies") {
        this.fireflyMaterial = wMat;
      }
      const wPoints = new THREE.Points(wGeo, wMat);
      wPoints.frustumCulled = false;
      this.root.add(wPoints);
      this.weatherPositions = wPos;
      this.weatherGeometry = wGeo;
    }

    // 1c. Banks of fog and heat haze: big soft sprites drifting low over the ground.
    if (this.weatherKind === "fog" || this.weatherKind === "heat" || this.weatherKind === "blizzard") {
      const fog = this.weatherKind === "fog";
      const heat = this.weatherKind === "heat";
      const hazeMat = pool.track(
        new THREE.SpriteMaterial({
          map: getSharedSoftDotTexture(),
          color: heat ? 0xffd59a : fog ? 0xdfe6ee : 0xf1f5f9,
          transparent: true,
          opacity: heat ? 0.075 : fog ? 0.2 : 0.11,
          depthWrite: false,
        }),
      );
      const count = fog ? 34 : heat ? 16 : 22;
      for (let i = 0; i < count; i += 1) {
        const sprite = new THREE.Sprite(hazeMat);
        const w = heat ? 7 + rng() * 6 : 6 + rng() * 6;
        sprite.scale.set(w, heat ? 1.2 + rng() * 0.8 : 2.4 + rng() * 1.8, 1);
        const baseY = heat ? 0.35 + rng() * 0.8 : 0.6 + rng() * 2.2;
        const baseX = (rng() - 0.5) * 34;
        const z = -16 + rng() * 22;
        sprite.position.set(baseX, baseY, z);
        sprite.renderOrder = 2;
        this.root.add(sprite);
        this.haze.push({ sprite, baseX, baseY, speed: (fog ? 0.22 : heat ? 0.1 : 2.6) * (0.6 + rng() * 0.8), phase: rng() * Math.PI * 2 });
      }
    }

    // 1d. Under water: light rippling over the sea floor.
    if (this.weatherKind === "underwater") {
      const mat = pool.track(
        new THREE.ShaderMaterial({
          vertexShader: CAUSTICS_VERT,
          fragmentShader: CAUSTICS_FRAG,
          uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x9cecff).multiplyScalar(0.42) }, uRadius: { value: 16 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      const plane = new THREE.Mesh(pool.track(new THREE.CircleGeometry(16, 48)), mat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.y = 0.03;
      plane.renderOrder = 1;
      this.root.add(plane);
      this.causticsMaterial = mat;
    }

    // 2. Soft Ground Contact Shadow Discs under all ground-placed props
    const propShadowGeo = pool.track(new THREE.PlaneGeometry(1, 1));
    const propShadowMat = pool.track(
      new THREE.MeshBasicMaterial({
        map: getSharedPropContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );

    for (const propSpec of actProps) {
      if (propSpec.placement.mode !== "ground" && propSpec.placement.mode !== "manual") continue;
      const solved = layout.entities.get(propSpec.id);
      if (!solved || solved.position[1] > 0.25) continue;
      const sx = Math.max(0.45, solved.dimensions[0] * solved.scale * 1.18);
      const sz = Math.max(0.45, solved.dimensions[2] * solved.scale * 1.18);
      const disc = new THREE.Mesh(propShadowGeo, propShadowMat);
      disc.rotation.x = -Math.PI * 0.5;
      disc.scale.set(sx, sz, 1);
      disc.position.set(solved.position[0], 0.004, solved.position[2]);
      this.root.add(disc);
    }

    // 3. Stateless Reaction Landing Dust / Sea-Foam Puff Bursts on `clay_drop`
    if (enableClayDropBursts) {
      const puffGeo = pool.track(new THREE.SphereGeometry(0.055, 8, 6));
      const isWater = actEnvironment.builder === "coastal_water";
      const puffMat = pool.track(
        new THREE.MeshBasicMaterial({
          color: isWater ? 0xe0f2fe : 0xe7dfd3,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      );

      let entityOrderIdx = 0;
      const registerLandingTarget = (entityId: string, isGround: boolean) => {
        const order = entityOrderIdx;
        entityOrderIdx += 1;
        if (!isGround) return;
        const solved = layout.entities.get(entityId);
        if (!solved) return;

        const stagger = Math.min(0.45, order * 0.075);
        const impactSec = stagger + 0.26;
        const radius = Math.max(0.28, Math.min(1.1, Math.max(solved.dimensions[0], solved.dimensions[2]) * 0.55));
        const burstGroup = new THREE.Group();
        burstGroup.position.set(solved.position[0], Math.max(0.02, solved.position[1] + 0.02), solved.position[2]);
        burstGroup.visible = false;

        const puffs: LandingBurstBinding["puffs"] = [];
        const puffCount = 8;
        for (let p = 0; p < puffCount; p += 1) {
          const angle = (p / puffCount) * Math.PI * 2 + rng() * 0.35;
          const mesh = new THREE.Mesh(puffGeo, puffMat);
          burstGroup.add(mesh);
          puffs.push({
            mesh,
            angle,
            lift: 0.08 + rng() * 0.1,
            size: 0.75 + rng() * 0.55,
          });
        }
        this.root.add(burstGroup);
        this.landingBursts.push({ group: burstGroup, impactSec, radius, puffs });
      };

      for (const actor of scene.cast) {
        const solved = layout.entities.get(actor.id);
        const onFloor =
          Boolean(solved?.visible !== false) &&
          (solved?.mode === "ground" ||
            (solved?.mode === "manual" && (solved?.position[1] ?? 1) <= 0.25));
        registerLandingTarget(actor.id, onFloor);
      }
      for (const prop of actProps) {
        const solved = layout.entities.get(prop.id);
        const onFloor =
          prop.placement.mode === "ground" ||
          (prop.placement.mode === "manual" && (solved?.position[1] ?? 1) <= 0.25);
        registerLandingTarget(prop.id, onFloor);
      }
    }
  }

  /**
   * Pure closed-form evaluation at `timeSec` (`0` mutable state -> 100% deterministic backward seeks!).
   */
  evaluateAt(timeSec: number): void {
    const t = Math.max(0, timeSec);

    // Update drifting air motes
    const spanY = 3.4;
    for (let i = 0; i < this.moteSpecs.length; i += 1) {
      const s = this.moteSpecs[i]!;
      const wx = s.baseX + Math.sin(t * s.freqX + s.phase) * 0.24;
      const rawY = s.baseY - 0.18 + t * s.driftY + Math.cos(t * s.freqY + s.phase) * 0.1;
      const wy = 0.18 + (((rawY % spanY) + spanY) % spanY);
      const wz = s.baseZ + Math.cos(t * s.freqX * 0.85 + s.phase) * 0.18;

      this.motePositions[i * 3] = wx;
      this.motePositions[i * 3 + 1] = wy;
      this.motePositions[i * 3 + 2] = wz;
    }
    const posAttr = this.moteGeometry.getAttribute("position") as THREE.BufferAttribute;
    posAttr.needsUpdate = true;

    // Update stateless weather layers (`rain`, `snow`, `embers`, `fireflies`)
    if (this.rainPositions && this.rainGeometry) {
      const spanRainY = 5.6;
      const windSlantX = this.rainSlant;
      for (let i = 0; i < this.rainSpecs.length; i += 1) {
        const d = this.rainSpecs[i]!;
        const rawY = d.baseY - t * d.speedY;
        const yTop = ((rawY % spanRainY) + spanRainY) % spanRainY;
        const xTop = d.baseX + (yTop / spanRainY) * this.rainLean;
        const o = i * 6;
        this.rainPositions[o] = xTop;
        this.rainPositions[o + 1] = yTop;
        this.rainPositions[o + 2] = d.baseZ;
        this.rainPositions[o + 3] = xTop + windSlantX;
        this.rainPositions[o + 4] = Math.max(0.01, yTop - d.streakLen);
        this.rainPositions[o + 5] = d.baseZ;
      }
      (this.rainGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;

      for (const sp of this.rainSplashes) {
        const u = ((t / sp.period + sp.phase) % 1 + 1) % 1;
        const s = Math.max(0.001, (0.25 + u * 1.45) * sp.maxScale);
        sp.mesh.scale.set(s, s, 1);
        sp.mesh.visible = u < 0.78;
      }
    } else if (this.weatherPositions && this.weatherGeometry) {
      const spanW =
        this.weatherKind === "snow" || this.weatherKind === "blizzard"
          ? 4.8
          : this.weatherKind === "underwater"
            ? 7
            : this.weatherKind === "embers" || this.weatherKind === "heat"
              ? 4.2
              : 2.6;
      for (let i = 0; i < this.weatherSpecs.length; i += 1) {
        const f = this.weatherSpecs[i]!;
        let wx: number;
        let wy: number;
        let wz: number;
        if (this.weatherKind === "fireflies") {
          wx = f.baseX + Math.sin(t * f.swayFreq + f.phase) * f.swayAmp;
          wy =
            0.3 +
            Math.max(
              0,
              Math.min(
                2.9,
                f.baseY - 0.3 + Math.sin(t * (f.swayFreq * 0.7) + f.phase * 1.4) * 0.26,
              ),
            );
          wz = f.baseZ + Math.cos(t * f.swayFreq * 0.8 + f.phase) * f.swayAmp;
        } else {
          const rawY = f.baseY + t * f.speedY;
          wy = 0.08 + (((rawY % spanW) + spanW) % spanW);
          wx = f.baseX + Math.sin(t * f.swayFreq + f.phase) * f.swayAmp;
          if (f.driftX !== 0) {
            const span = 26;
            wx = ((((wx + t * f.driftX + span / 2) % span) + span) % span) - span / 2;
          }
          wz = f.baseZ + Math.cos(t * f.swayFreq * 0.75 + f.phase) * (f.swayAmp * 0.65);
        }
        this.weatherPositions[i * 3] = wx;
        this.weatherPositions[i * 3 + 1] = wy;
        this.weatherPositions[i * 3 + 2] = wz;
      }
      (this.weatherGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      if (this.fireflyMaterial) {
        this.fireflyMaterial.opacity = 0.56 + 0.28 * (0.5 + 0.5 * Math.sin(t * 2.4));
      }
    }

    if (this.lightning) {
      const flash = lightningFlashAt(t, this.lightning.seed);
      this.lightning.light.intensity = flash * 5.5;
      this.lightning.bolt.visible = flash > 0.35;
    }
    for (const h of this.haze) {
      const span = 34;
      const x = ((((h.baseX + t * h.speed + span / 2) % span) + span) % span) - span / 2;
      h.sprite.position.x = x;
      h.sprite.position.y = h.baseY + Math.sin(t * 0.35 + h.phase) * 0.12;
    }
    if (this.causticsMaterial) this.causticsMaterial.uniforms.uTime!.value = t;

    // Update reaction landing dust puffs (`0..0.46s` window after each `clay_drop` impact)
    for (const burst of this.landingBursts) {
      const dt = t - burst.impactSec;
      if (dt <= 0 || dt >= 0.46) {
        burst.group.visible = false;
        continue;
      }
      burst.group.visible = true;
      const u = dt / 0.46;
      const spread = easeDirector(u, "out");
      const shrink = 1 - easeDirector(u, "in");

      for (const p of burst.puffs) {
        const dist = burst.radius * (0.35 + spread * 0.95);
        p.mesh.position.set(
          Math.cos(p.angle) * dist,
          Math.sin(u * Math.PI) * p.lift,
          Math.sin(p.angle) * dist,
        );
        const s = Math.max(0.001, p.size * (0.55 + spread * 0.75) * shrink);
        p.mesh.scale.set(s * 1.25, s * 0.72, s * 1.25);
      }
    }
  }
}
