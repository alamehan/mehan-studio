import { findCatalogCostume, resolveCharacterMotionClipId } from "@mehan-studio/assets-core";
import type { CastAccessory, CastRigStyle, FaceExpression } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import { buildAccessoryGroup, KIT_ONLY_ACCESSORIES } from "./AccessoryKit.js";
import {
  evaluateAction3Phase,
  evaluateBlink01,
  evaluateVisemeShape,
  settleDirector,
} from "../math/AnimationDirectorKinematics.js";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";
import { ExpressiveFaceOverlay, inferExpressionFromClip } from "./ExpressiveFaceOverlay.js";

export interface BuildRigOptions {
  actorId: string;
  rigStyle?: CastRigStyle;
  accentColor?: string;
  accessory?: CastAccessory;
  costumeId: string;
  bodyBuild: "slim" | "regular" | "stocky";
  seed: number;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
}

export interface PoseEvalInput {
  timeSec: number;
  activeClip: string;
  clipLocalSec: number;
  /**
   * Optional previous clip for stateless 0.22s smoothstep dual-pose crossfading.
   */
  prevClip?: string;
  prevClipLocalSec?: number;
  blendWeight01?: number;
  /**
   * True ONLY when `activeBeat.speaker === "actor:" + actorId`.
   * Prevents background actors from moving their mouths to narrator voiceover.
   */
  isSpeakingThisActor: boolean;
  speechRms01: number;
  activeWordText?: string;
  lookAtWorldPos?: THREE.Vector3;
  isSeated?: boolean;
  /**
   * Optional reference-style 2.5D facial expression override (auto-inferred from `activeClip` if omitted).
   */
  expression?: FaceExpression;
  /**
   * Optional exact integrated walking distance in meters for zero-foot-slide locomotion phase locking.
   */
  walkDistanceM?: number;
}

export interface RigJointPose {
  hipsPosX: number;
  hipsPosY: number;
  hipsPosZ: number;
  hipsRotX: number;
  hipsRotY: number;
  hipsRotZ: number;
  chestRotX: number;
  chestRotY: number;
  chestRotZ: number;
  neckRotX: number;
  neckRotY: number;
  neckRotZ: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  shoulderLRotX: number;
  shoulderLRotY: number;
  shoulderLRotZ: number;
  elbowLRotX: number;
  elbowLRotY: number;
  elbowLRotZ: number;
  shoulderRRotX: number;
  shoulderRRotY: number;
  shoulderRRotZ: number;
  elbowRRotX: number;
  elbowRRotY: number;
  elbowRRotZ: number;
  hipLRotX: number;
  hipLRotY: number;
  hipLRotZ: number;
  kneeLRotX: number;
  hipRRotX: number;
  hipRRotY: number;
  hipRRotZ: number;
  kneeRRotX: number;
  browLRotZ: number;
  browRRotZ: number;
  expressionLidBias: number;
  forceOpenMouth01: number;
}

function lerpNum(a: number, b: number, w: number): number {
  return a + (b - a) * w;
}

function lerpRigJointPose(a: RigJointPose, b: RigJointPose, w: number): RigJointPose {
  return {
    hipsPosX: lerpNum(a.hipsPosX, b.hipsPosX, w),
    hipsPosY: lerpNum(a.hipsPosY, b.hipsPosY, w),
    hipsPosZ: lerpNum(a.hipsPosZ, b.hipsPosZ, w),
    hipsRotX: lerpNum(a.hipsRotX, b.hipsRotX, w),
    hipsRotY: lerpNum(a.hipsRotY, b.hipsRotY, w),
    hipsRotZ: lerpNum(a.hipsRotZ, b.hipsRotZ, w),
    chestRotX: lerpNum(a.chestRotX, b.chestRotX, w),
    chestRotY: lerpNum(a.chestRotY, b.chestRotY, w),
    chestRotZ: lerpNum(a.chestRotZ, b.chestRotZ, w),
    neckRotX: lerpNum(a.neckRotX, b.neckRotX, w),
    neckRotY: lerpNum(a.neckRotY, b.neckRotY, w),
    neckRotZ: lerpNum(a.neckRotZ, b.neckRotZ, w),
    headRotX: lerpNum(a.headRotX, b.headRotX, w),
    headRotY: lerpNum(a.headRotY, b.headRotY, w),
    headRotZ: lerpNum(a.headRotZ, b.headRotZ, w),
    shoulderLRotX: lerpNum(a.shoulderLRotX, b.shoulderLRotX, w),
    shoulderLRotY: lerpNum(a.shoulderLRotY, b.shoulderLRotY, w),
    shoulderLRotZ: lerpNum(a.shoulderLRotZ, b.shoulderLRotZ, w),
    elbowLRotX: lerpNum(a.elbowLRotX, b.elbowLRotX, w),
    elbowLRotY: lerpNum(a.elbowLRotY, b.elbowLRotY, w),
    elbowLRotZ: lerpNum(a.elbowLRotZ, b.elbowLRotZ, w),
    shoulderRRotX: lerpNum(a.shoulderRRotX, b.shoulderRRotX, w),
    shoulderRRotY: lerpNum(a.shoulderRRotY, b.shoulderRRotY, w),
    shoulderRRotZ: lerpNum(a.shoulderRRotZ, b.shoulderRRotZ, w),
    elbowRRotX: lerpNum(a.elbowRRotX, b.elbowRRotX, w),
    elbowRRotY: lerpNum(a.elbowRRotY, b.elbowRRotY, w),
    elbowRRotZ: lerpNum(a.elbowRRotZ, b.elbowRRotZ, w),
    hipLRotX: lerpNum(a.hipLRotX, b.hipLRotX, w),
    hipLRotY: lerpNum(a.hipLRotY, b.hipLRotY, w),
    hipLRotZ: lerpNum(a.hipLRotZ, b.hipLRotZ, w),
    kneeLRotX: lerpNum(a.kneeLRotX, b.kneeLRotX, w),
    hipRRotX: lerpNum(a.hipRRotX, b.hipRRotX, w),
    hipRRotY: lerpNum(a.hipRRotY, b.hipRRotY, w),
    hipRRotZ: lerpNum(a.hipRRotZ, b.hipRRotZ, w),
    kneeRRotX: lerpNum(a.kneeRRotX, b.kneeRRotX, w),
    browLRotZ: lerpNum(a.browLRotZ, b.browLRotZ, w),
    browRRotZ: lerpNum(a.browRRotZ, b.browRRotZ, w),
    expressionLidBias: lerpNum(a.expressionLidBias, b.expressionLidBias, w),
    forceOpenMouth01: lerpNum(a.forceOpenMouth01, b.forceOpenMouth01, w),
  };
}

const DEFAULT_STICKMAN_ACCENTS = [
  0x2563eb, // Cobalt Blue
  0xea580c, // Warm Tangerine
  0x16a34a, // Emerald Green
  0x7c3aed, // Royal Violet
  0xe11d48, // Rose Crimson
  0x0284c7, // Sky Cyan
] as const;

let sharedContactShadowTex: THREE.DataTexture | null = null;

function getSharedContactShadowTexture(): THREE.DataTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = (x / (size - 1)) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const falloff = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.2);
      const o = (y * size + x) * 4;
      data[o] = 18;
      data[o + 1] = 16;
      data[o + 2] = 28;
      data[o + 3] = Math.round(falloff * 145);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedContactShadowTex = tex;
  return tex;
}

function hashActorId(id: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function parseHexAccent(raw: string | undefined, fallback: number): number {
  if (!raw || !/^#[0-9a-fA-F]{6}$/.test(raw)) return fallback;
  return Number.parseInt(raw.slice(1), 16);
}

export function evaluateMehanRigPoseStatic(options: {
  actorId?: string;
  seed?: number;
  baseHipsY?: number;
  timeSec: number;
  activeClip: string;
  clipLocalSec: number;
  prevClip?: string;
  prevClipLocalSec?: number;
  blendWeight01?: number;
  isSeated?: boolean;
  walkDistanceM?: number;
}): RigJointPose {
  const actorHash = hashActorId(options.actorId ?? "retarget-actor", options.seed ?? 42);
  const baseHipsY = options.baseHipsY ?? 0.88;
  const isSeated = Boolean(options.isSeated);
  const active = MehanRig.computePoseForHash(
    actorHash,
    baseHipsY,
    options.activeClip,
    options.clipLocalSec,
    options.timeSec,
    isSeated,
    0,
    options.walkDistanceM,
  );
  const rawBlend = options.blendWeight01 ?? 1;
  const blendW = rawBlend < 0 ? 0 : rawBlend > 1 ? 1 : rawBlend;
  if (options.prevClip && options.prevClip !== options.activeClip && blendW < 0.9999) {
    const prev = MehanRig.computePoseForHash(
      actorHash,
      baseHipsY,
      options.prevClip,
      options.prevClipLocalSec ?? 0,
      options.timeSec,
      isSeated,
      0,
      options.walkDistanceM,
    );
    return lerpRigJointPose(prev, active, blendW);
  }
  return active;
}

/** Standing clips that rest the weight on one leg (locomotion, sitting and big-body clips own their legs). */
const WEIGHT_SHIFT_CLIPS: ReadonlySet<string> = new Set([
  "idle", "idle_relaxed", "idle_attentive", "idle_arms_crossed",
  "explain", "explain_calm", "explain_excited", "point_camera", "point_prop", "point_up_idea",
  "present_board", "count_list", "compare_weigh", "welcome_open", "wave", "nod", "head_shake_no",
  "listen_tilt", "think", "confused_scratch", "shrug", "anxious_glance", "thumbs_up", "laugh_chuckle",
  "sigh_relief", "phone_call", "phone_scroll", "hold_inspect", "drink_sip", "eat_bite", "cook_stir", "salute_ready",
]);

export class MehanRig {
  readonly actorId: string;
  readonly rigStyle: CastRigStyle;
  readonly seed: number;
  private readonly actorHash: number;
  private readonly baseHipsY: number;
  readonly root: THREE.Group;
  readonly hips: THREE.Group;
  readonly chest: THREE.Group;
  readonly neck: THREE.Group;
  readonly head: THREE.Group;
  readonly jaw: THREE.Group;
  readonly shoulderL: THREE.Group;
  readonly shoulderR: THREE.Group;
  readonly elbowL: THREE.Group;
  readonly elbowR: THREE.Group;
  readonly gripSocketL: THREE.Group;
  readonly gripSocketR: THREE.Group;
  readonly hipL: THREE.Group;
  readonly hipR: THREE.Group;
  readonly kneeL: THREE.Group;
  readonly kneeR: THREE.Group;

  private readonly browL: THREE.Mesh;
  private readonly browR: THREE.Mesh;
  private readonly eyelidL: THREE.Mesh;
  private readonly eyelidR: THREE.Mesh;
  private readonly pupilPivotL: THREE.Group;
  private readonly pupilPivotR: THREE.Group;
  private readonly mouthMark: THREE.Mesh;
  private readonly stickSmileArc: THREE.Group | null;
  private readonly hairSweepPivot: THREE.Group | null;
  private readonly coatSkirtPivot: THREE.Group | null;
  private readonly contactShadow: THREE.Mesh;
  private readonly faceOverlay: ExpressiveFaceOverlay | null = null;

  constructor(options: BuildRigOptions) {
    this.actorId = options.actorId;
    this.rigStyle = options.rigStyle ?? "stickman";
    this.seed = options.seed;
    this.actorHash = hashActorId(options.actorId, options.seed);
    const pool = options.pool;

    this.root = new THREE.Group();
    this.root.name = `actor-${options.actorId}`;

    // 0. Grounded Soft Radial Contact Shadow Disc (`cueLight` — zero floating feet!)
    const shadowMat = pool.track(
      new THREE.MeshBasicMaterial({
        map: getSharedContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const shadowSpan = this.rigStyle === "stickman" ? 0.56 : 0.68;
    this.contactShadow = new THREE.Mesh(
      pool.track(new THREE.PlaneGeometry(shadowSpan, shadowSpan * 0.84)),
      shadowMat,
    );
    this.contactShadow.rotation.x = -Math.PI * 0.5;
    this.contactShadow.position.set(0, 0.005, 0.01);
    this.root.add(this.contactShadow);

    if (this.rigStyle === "stickman" || this.rigStyle === "alamehan") {
      // =========================================================================
      // EDITORIAL 3D STICKMAN / ALAMEHAN PROTAGONIST (`~3.75 Head-Heights`)
      // - `alamehan`: Signature Cobalt Blue (#2563eb) clean creator jacket, sculpted dark hair quiff,
      //   dark inner tee lapel, and reference-grade 2.5D Expressive Face Overlay!
      // =========================================================================
      const isAlamehanStyle = this.rigStyle === "alamehan";
      this.baseHipsY = 0.88;
      const buildFactor =
        options.bodyBuild === "slim" ? 0.92 : options.bodyBuild === "stocky" ? 1.12 : 1.0;

      const costume = findCatalogCostume(options.costumeId);
      const defaultAccent = isAlamehanStyle
        ? 0x2563eb
        : DEFAULT_STICKMAN_ACCENTS[this.actorHash % DEFAULT_STICKMAN_ACCENTS.length]!;
      const accentHex = parseHexAccent(
        options.accentColor,
        isAlamehanStyle ? 0x2563eb : costume ? costume.torsoTintHex : defaultAccent,
      );

      const headMat = pool.track(
        options.stylePack.createMaterial(
          "paper",
          { tintHex: isAlamehanStyle ? 0xf6d5b8 : 0xfcf9f4 },
          options.styleParams,
        ),
      );
      const limbInkMat = pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: 0x201a28 }, options.styleParams),
      );
      const accentMat = pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: accentHex }, options.styleParams),
      );
      const featureInkMat = pool.track(
        options.stylePack.createMaterial("metal", { tintHex: 0x181120 }, options.styleParams),
      );
      const soleWhiteMat = pool.track(
        options.stylePack.createMaterial("paper", { tintHex: 0xf1f5f9 }, options.styleParams),
      );
      const tongueMat = pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: 0xd96b78 }, options.styleParams),
      );
      const glassLensMat = pool.track(
        options.stylePack.createMaterial(
          "glass",
          { tintHex: 0xdbeafe, opacity: 0.3 },
          options.styleParams,
        ),
      );

      // 1. Pelvis / Hips Pivot (`y = 0.88m` — tucked compact hip cup, zero dangling center ball!)
      this.hips = new THREE.Group();
      this.hips.position.set(0, this.baseHipsY, 0);
      this.root.add(this.hips);

      const hipUnderCup = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.068 * buildFactor, 20, 14)),
        limbInkMat,
      );
      hipUnderCup.scale.set(1.12, 0.56, 0.86);
      hipUnderCup.position.set(0, 0.016, 0);
      hipUnderCup.castShadow = true;
      this.hips.add(hipUnderCup);

      // 2. Seamless Tapered Editorial Tunic (`LatheGeometry`, soft sloped shoulders, porcelain crew-neck collar)
      this.chest = new THREE.Group();
      this.chest.position.set(0, 0.045, 0);
      this.hips.add(this.chest);

      const tunicProfile: THREE.Vector2[] = [
        new THREE.Vector2(0.001, -0.014),
        new THREE.Vector2(0.056, -0.01),
        new THREE.Vector2(0.072, 0.014),
        new THREE.Vector2(0.075, 0.065),
        new THREE.Vector2(0.078, 0.135),
        new THREE.Vector2(0.086, 0.215),
        new THREE.Vector2(0.093, 0.285),
        new THREE.Vector2(0.091, 0.325),
        new THREE.Vector2(0.078, 0.352),
        new THREE.Vector2(0.056, 0.369),
        new THREE.Vector2(0.033, 0.376),
        new THREE.Vector2(0.001, 0.378),
      ];
      const tunicGeo = pool.track(new THREE.LatheGeometry(tunicProfile, 26));
      const tunicMesh = new THREE.Mesh(tunicGeo, accentMat);
      tunicMesh.scale.set(1.18 * buildFactor, 1.0, 0.86 * buildFactor);
      tunicMesh.castShadow = true;
      tunicMesh.receiveShadow = true;
      this.chest.add(tunicMesh);

      // Subtle dark-ink belt/hem piping at sweater base for crisp visual separation
      const hemTrim = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(0.072 * buildFactor, 0.0065, 8, 26)),
        limbInkMat,
      );
      hemTrim.rotation.x = Math.PI * 0.5;
      hemTrim.scale.set(1.18, 0.86, 1.0);
      hemTrim.position.set(0, 0.01, 0);
      this.chest.add(hemTrim);

      // Crisp porcelain crew-neck collar ring
      const collarRing = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(0.036 * buildFactor, 0.0082, 10, 24)),
        headMat,
      );
      collarRing.rotation.x = Math.PI * 0.5;
      collarRing.scale.set(1.12, 0.96, 1.0);
      collarRing.position.set(0, 0.374, 0.002);
      collarRing.castShadow = true;
      this.chest.add(collarRing);

      // Optional Editorial Tie accessory (knot + tapered blade following chest slope)
      const accessory = options.accessory ?? "none";
      if (accessory === "tie") {
        const tieKnot = new THREE.Mesh(
          pool.track(new THREE.SphereGeometry(0.013, 10, 10)),
          featureInkMat,
        );
        tieKnot.scale.set(1.05, 0.9, 0.72);
        tieKnot.position.set(0, 0.356, 0.044 * buildFactor);
        const tieBlade = new THREE.Mesh(
          pool.track(new THREE.CylinderGeometry(0.008, 0.019, 0.165, 4)),
          featureInkMat,
        );
        tieBlade.rotation.y = Math.PI * 0.25;
        tieBlade.rotation.x = -0.14;
        tieBlade.scale.set(1.0, 1.0, 0.34);
        tieBlade.position.set(0, 0.272, 0.068 * buildFactor);
        this.chest.add(tieKnot, tieBlade);
      }

      this.coatSkirtPivot = null;
      this.hairSweepPivot = null;

      // 3. Neck & Sculpted Porcelain Bean Head (`Rx = 0.172m, Ry = 0.157m, Rz = 0.159m`)
      this.neck = new THREE.Group();
      this.neck.position.set(0, 0.374, 0);
      this.chest.add(this.neck);

      const neckStem = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.023, 0.027, 0.052, 14)),
        limbInkMat,
      );
      neckStem.position.set(0, 0.022, 0);
      this.neck.add(neckStem);

      this.head = new THREE.Group();
      this.head.position.set(0, 0.042, 0);
      this.neck.add(this.head);

      const beanHead = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.162, 32, 26)),
        headMat,
      );
      beanHead.scale.set(1.06, 0.97, 0.98);
      beanHead.position.set(0, 0.152, 0);
      beanHead.castShadow = true;
      beanHead.receiveShadow = true;
      this.head.add(beanHead);

      // Signature Alamehan sculpted neat hair quiff + dark inner tee strip + curved 2.5D Expressive Face Overlay
      if (isAlamehanStyle) {
        const innerTeePanel = new THREE.Mesh(
          pool.track(new THREE.BoxGeometry(0.068 * buildFactor, 0.31, 0.045)),
          limbInkMat,
        );
        innerTeePanel.position.set(0, 0.21, 0.064 * buildFactor);
        this.chest.add(innerTeePanel);

        const hairCap = new THREE.Mesh(
          pool.track(new THREE.SphereGeometry(0.169, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56)),
          limbInkMat,
        );
        hairCap.scale.set(1.08, 0.96, 1.02);
        hairCap.position.set(0, 0.168, -0.012);
        hairCap.rotation.x = -0.22;
        hairCap.castShadow = true;
        const hairQuiff = new THREE.Mesh(
          pool.track(new THREE.SphereGeometry(0.088, 18, 14)),
          limbInkMat,
        );
        hairQuiff.scale.set(1.42, 0.72, 1.02);
        hairQuiff.position.set(0.025, 0.295, 0.048);
        hairQuiff.rotation.z = -0.18;
        hairQuiff.castShadow = true;
        this.head.add(hairCap, hairQuiff);
      }

      // Mount reference-grade 2.5D Expressive Face Overlay cleanly on front cranium
      this.faceOverlay = new ExpressiveFaceOverlay({
        rx: 0.174,
        ry: 0.159,
        rz: 0.164,
        centerOffset: [0, 0.148, 0.002],
        pool,
      });
      this.head.add(this.faceOverlay.mesh);

      // Surface-Wrapped Expressive Eyes (consistent directional catchlight, zero stacked lidLine clutter!)
      const eyeOvalGeo = pool.track(new THREE.SphereGeometry(0.02, 16, 14));
      const sparkleGeo = pool.track(new THREE.SphereGeometry(0.0046, 8, 8));
      const eyelidCapGeo = pool.track(
        new THREE.SphereGeometry(0.0225, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      );
      const browGeo = pool.track(new THREE.CapsuleGeometry(0.0054, 0.028, 8, 12));

      const buildStickEye = (side: -1 | 1) => {
        const eyeGroup = new THREE.Group();
        eyeGroup.position.set(side * 0.05, 0.148, 0.1505);
        eyeGroup.rotation.y = side * 0.27;
        eyeGroup.rotation.x = 0.03;

        const pupilPivot = new THREE.Group();
        eyeGroup.add(pupilPivot);

        const eyeDot = new THREE.Mesh(eyeOvalGeo, featureInkMat);
        eyeDot.scale.set(0.82, 1.18, 0.36);
        pupilPivot.add(eyeDot);

        // Directional upper-left micro-catchlight (shared light direction across both eyes)
        const sparkle = new THREE.Mesh(sparkleGeo, headMat);
        sparkle.scale.set(1.0, 1.0, 0.45);
        sparkle.position.set(-0.0048, 0.0082, 0.0068);
        pupilPivot.add(sparkle);

        const eyelid = new THREE.Mesh(eyelidCapGeo, headMat);
        eyelid.scale.set(0.96, 1.2, 0.52);
        eyelid.rotation.x = -1.18;
        eyeGroup.add(eyelid);

        this.head.add(eyeGroup);

        // Surface-aligned brow carrier so dynamic `browRotZ` rotates cleanly on the forehead tangent plane
        const browMount = new THREE.Group();
        browMount.position.set(side * 0.05, 0.191, 0.145);
        browMount.rotation.set(-0.18, side * 0.27, 0);
        this.head.add(browMount);

        const brow = new THREE.Mesh(browGeo, featureInkMat);
        brow.rotation.z = Math.PI * 0.5;
        browMount.add(brow);
        return { brow, eyelid, pupilPivot };
      };

      const eyeL = buildStickEye(-1);
      const eyeR = buildStickEye(1);
      this.browL = eyeL.brow;
      this.browR = eyeR.brow;
      this.eyelidL = eyeL.eyelid;
      this.eyelidR = eyeR.eyelid;
      this.pupilPivotL = eyeL.pupilPivot;
      this.pupilPivotR = eyeR.pupilPivot;

      // Surface-Fitted Editorial Accessories (`glasses` with curved wraparound temple arms, tailored `cap` / `hardhat`, `headband`)
      if (accessory === "glasses") {
        const rimGeo = pool.track(new THREE.TorusGeometry(0.032, 0.0038, 10, 26));
        const lensGeo = pool.track(new THREE.CircleGeometry(0.03, 20));
        const templeArcSpan = 0.86;
        const templeArcGeo = pool.track(
          new THREE.TorusGeometry(0.161, 0.0034, 8, 18, templeArcSpan),
        );
        const hingeLugGeo = pool.track(new THREE.CylinderGeometry(0.0034, 0.0034, 0.01, 8));

        const templeCarrier = new THREE.Group();
        templeCarrier.position.set(0, 0.149, 0);
        templeCarrier.scale.set(1.074, 1.0, 1.012);
        this.head.add(templeCarrier);

        for (const side of [-1, 1] as const) {
          const rimGroup = new THREE.Group();
          rimGroup.position.set(side * 0.05, 0.149, 0.1535);
          rimGroup.rotation.y = side * 0.24;
          const rim = new THREE.Mesh(rimGeo, featureInkMat);
          const lens = new THREE.Mesh(lensGeo, glassLensMat);
          lens.position.z = -0.0005;
          rimGroup.add(rim, lens);
          this.head.add(rimGroup);

          const phi = side === 1 ? 0.23 : Math.PI - 1.09;
          const templeArc = new THREE.Mesh(templeArcGeo, featureInkMat);
          templeArc.rotation.set(Math.PI * 0.5, 0, phi);
          templeCarrier.add(templeArc);

          const lug = new THREE.Mesh(hingeLugGeo, featureInkMat);
          lug.rotation.x = Math.PI * 0.5;
          lug.position.set(side * 0.081, 0.149, 0.145);
          this.head.add(lug);
        }
        const bridgeSpan = Math.PI * 0.72;
        const bridge = new THREE.Mesh(
          pool.track(new THREE.TorusGeometry(0.0185, 0.0035, 8, 14, bridgeSpan)),
          featureInkMat,
        );
        bridge.rotation.z = Math.PI * 0.5 - bridgeSpan * 0.5;
        bridge.position.set(0, 0.139, 0.1575);
        this.head.add(bridge);
      } else if (accessory === "cap" || accessory === "hardhat") {
        const capGroup = new THREE.Group();
        capGroup.position.set(0, 0.162, -0.004);
        capGroup.rotation.x = -0.07;

        const dome = new THREE.Mesh(
          pool.track(
            new THREE.SphereGeometry(0.166, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.48),
          ),
          accentMat,
        );
        dome.scale.set(1.065, 0.95, 1.0);
        dome.castShadow = true;
        capGroup.add(dome);

        const capBtn = new THREE.Mesh(
          pool.track(new THREE.SphereGeometry(0.012, 10, 8)),
          limbInkMat,
        );
        capBtn.position.set(0, 0.158, 0);
        capGroup.add(capBtn);

        const brim = new THREE.Mesh(
          pool.track(new THREE.CylinderGeometry(0.152, 0.172, 0.013, 24, 1, false, -0.82, 1.64)),
          accentMat,
        );
        brim.position.set(0, 0.02, 0.056);
        brim.rotation.x = 0.14;
        brim.castShadow = true;
        capGroup.add(brim);

        if (accessory === "hardhat") {
          const ridge = new THREE.Mesh(
            pool.track(new THREE.CapsuleGeometry(0.012, 0.18, 6, 12)),
            soleWhiteMat,
          );
          ridge.rotation.x = Math.PI * 0.5;
          ridge.position.set(0, 0.148, 0.01);
          capGroup.add(ridge);
        }
        this.head.add(capGroup);
      } else if (accessory === "headband") {
        const band = new THREE.Mesh(
          pool.track(new THREE.TorusGeometry(0.16, 0.014, 10, 28)),
          accentMat,
        );
        band.rotation.x = Math.PI * 0.5 - 0.1;
        band.scale.set(1.065, 0.99, 1.0);
        band.position.set(0, 0.198, 0);
        this.head.add(band);
      } else if (KIT_ONLY_ACCESSORIES.includes(accessory)) {
        const kit = buildAccessoryGroup(accessory, {
          pool,
          stylePack: options.stylePack,
          ...(options.styleParams ? { styleParams: options.styleParams } : {}),
          accentHex,
          fit: { centre: [0, 0.165, 0.005], radius: 0.162, topY: 0.335, hairRadius: 0.17 },
        });
        if (kit) this.head.add(kit);
      }

      // Dual-State Expressive 3D Mouth (`stickSmileArc` at rest + dynamic `mouthMark` 3D viseme cavity when speaking!)
      this.jaw = new THREE.Group();
      this.jaw.position.set(0, 0.108, 0.15);
      this.head.add(this.jaw);

      const mouthCarrier = new THREE.Group();
      mouthCarrier.rotation.x = 0.25;
      this.jaw.add(mouthCarrier);

      const smileGroup = new THREE.Group();
      const smileRadius = 0.0235;
      const smileTube = 0.005;
      const smileSpan = Math.PI * 0.64;
      const smileStartAngle = -Math.PI * 0.5 - smileSpan * 0.5;
      const smileTorus = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(smileRadius, smileTube, 8, 20, smileSpan)),
        featureInkMat,
      );
      smileTorus.rotation.z = smileStartAngle;
      smileTorus.position.y = smileRadius * 0.78;
      smileGroup.add(smileTorus);

      const smileCapGeo = pool.track(new THREE.SphereGeometry(smileTube, 8, 8));
      for (const ang of [smileStartAngle, smileStartAngle + smileSpan]) {
        const cap = new THREE.Mesh(smileCapGeo, featureInkMat);
        cap.position.set(
          Math.cos(ang) * smileRadius,
          smileRadius * 0.78 + Math.sin(ang) * smileRadius,
          0,
        );
        smileGroup.add(cap);
      }
      mouthCarrier.add(smileGroup);
      this.stickSmileArc = smileGroup;

      this.mouthMark = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.016, 14, 12)),
        featureInkMat,
      );
      this.mouthMark.scale.set(1.0, 0.52, 0.34);
      this.mouthMark.visible = false;
      const innerTongue = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.0095, 10, 8)),
        tongueMat,
      );
      innerTongue.position.set(0, -0.0055, 0.005);
      innerTongue.scale.set(1.05, 0.62, 0.45);
      this.mouthMark.add(innerTongue);
      mouthCarrier.add(this.mouthMark);

      // 4. Tapered Rubber-Hose Arms + Sculpted 3D Cartoon Hands with Thumb Silhouette
      const shoulderCapGeo = pool.track(new THREE.SphereGeometry(0.0245, 12, 10));
      const elbowCapGeo = pool.track(new THREE.SphereGeometry(0.0205, 12, 10));
      const upperArmGeo = pool.track(new THREE.CylinderGeometry(0.0235, 0.0205, 0.22, 14));
      const foreArmGeo = pool.track(new THREE.CylinderGeometry(0.0205, 0.0175, 0.21, 14));
      const palmGeo = pool.track(new THREE.SphereGeometry(0.029, 14, 12));
      const thumbGeo = pool.track(new THREE.CapsuleGeometry(0.0098, 0.02, 6, 10));

      const buildStickArm = (side: -1 | 1) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * (0.104 * buildFactor), 0.336, 0);
        this.chest.add(shoulder);

        const sJoint = new THREE.Mesh(shoulderCapGeo, limbInkMat);
        shoulder.add(sJoint);

        const upper = new THREE.Mesh(upperArmGeo, limbInkMat);
        upper.position.set(0, -0.115, 0);
        upper.castShadow = true;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.228, 0);
        shoulder.add(elbow);

        const eJoint = new THREE.Mesh(elbowCapGeo, limbInkMat);
        elbow.add(eJoint);

        const fore = new THREE.Mesh(foreArmGeo, limbInkMat);
        fore.position.set(0, -0.11, 0);
        fore.castShadow = true;
        elbow.add(fore);

        const handGroup = new THREE.Group();
        handGroup.position.set(0, -0.228, 0.004);
        elbow.add(handGroup);

        const palm = new THREE.Mesh(palmGeo, limbInkMat);
        palm.scale.set(0.74, 1.18, 0.96);
        palm.castShadow = true;
        handGroup.add(palm);

        const thumb = new THREE.Mesh(thumbGeo, limbInkMat);
        thumb.position.set(-side * 0.007, 0.008, 0.022);
        thumb.rotation.x = -0.68;
        thumb.rotation.z = side * 0.26;
        thumb.castShadow = true;
        handGroup.add(thumb);

        const gripSocket = new THREE.Group();
        gripSocket.position.set(0, -0.238, 0.038);
        elbow.add(gripSocket);

        return { shoulder, elbow, gripSocket };
      };

      const leftArm = buildStickArm(-1);
      const rightArm = buildStickArm(1);
      this.shoulderL = leftArm.shoulder;
      this.elbowL = leftArm.elbow;
      this.gripSocketL = leftArm.gripSocket;
      this.shoulderR = rightArm.shoulder;
      this.elbowR = rightArm.elbow;
      this.gripSocketR = rightArm.gripSocket;

      // 5. Tapered Rubber-Hose Legs + Grounded Flat-Soled Pill Sneakers (`0.000m` exact floor plant!)
      const hipCapGeo = pool.track(new THREE.SphereGeometry(0.0265, 12, 10));
      const kneeCapGeo = pool.track(new THREE.SphereGeometry(0.0235, 12, 10));
      const thighGeo = pool.track(new THREE.CylinderGeometry(0.0265, 0.023, 0.41, 14));
      const calfGeo = pool.track(new THREE.CylinderGeometry(0.0225, 0.0185, 0.4, 14));
      const shoeUpperGeo = pool.track(new THREE.CapsuleGeometry(0.028, 0.076, 10, 16));
      const shoeSoleGeo = pool.track(new THREE.CapsuleGeometry(0.03, 0.08, 6, 14));
      const heelTabGeo = pool.track(new THREE.BoxGeometry(0.024, 0.018, 0.012));

      const buildStickLeg = (side: -1 | 1) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.058 * buildFactor, -0.015, 0);
        this.hips.add(hip);

        hip.add(new THREE.Mesh(hipCapGeo, limbInkMat));

        const thigh = new THREE.Mesh(thighGeo, limbInkMat);
        thigh.position.set(0, -0.21, 0);
        thigh.castShadow = true;
        hip.add(thigh);

        const knee = new THREE.Group();
        knee.position.set(0, -0.42, 0);
        hip.add(knee);

        knee.add(new THREE.Mesh(kneeCapGeo, limbInkMat));

        const calf = new THREE.Mesh(calfGeo, limbInkMat);
        calf.position.set(0, -0.205, 0);
        calf.castShadow = true;
        knee.add(calf);

        // Grounded Pill Sneaker (`y = -0.445m` bottom sole = `0.88 - 0.015 - 0.42 - 0.445 = 0.000m`!)
        const shoeGroup = new THREE.Group();
        shoeGroup.position.set(side * 0.006, -0.42, 0.032);
        shoeGroup.rotation.y = side * 0.14;
        shoeGroup.rotation.z = side * 0.04; // Counter-levels outward A-stance so sole sits flat on ground
        knee.add(shoeGroup);

        const shoeUpper = new THREE.Mesh(shoeUpperGeo, limbInkMat);
        shoeUpper.rotation.x = Math.PI * 0.5;
        shoeUpper.scale.set(1.04, 1.0, 0.76);
        shoeUpper.position.set(0, 0.002, 0);
        shoeUpper.castShadow = true;
        shoeUpper.receiveShadow = true;
        shoeGroup.add(shoeUpper);

        const shoeSole = new THREE.Mesh(shoeSoleGeo, soleWhiteMat);
        shoeSole.rotation.x = Math.PI * 0.5;
        shoeSole.scale.set(1.06, 1.02, 0.24);
        shoeSole.position.set(0, -0.018, 0);
        shoeSole.castShadow = true;
        shoeSole.receiveShadow = true;
        shoeGroup.add(shoeSole);

        const heelTab = new THREE.Mesh(heelTabGeo, accentMat);
        heelTab.position.set(0, 0.006, -0.062);
        shoeGroup.add(heelTab);

        return { hip, knee };
      };

      const legL = buildStickLeg(-1);
      const legR = buildStickLeg(1);
      this.hipL = legL.hip;
      this.kneeL = legL.knee;
      this.hipR = legR.hip;
      this.kneeR = legR.knee;
      return;
    }

    this.stickSmileArc = null;

    // =========================================================================
    // LEGACY / OPTIONAL COSTUMED MANNEQUIN (`rigStyle === "mannequin"`)
    // =========================================================================
    this.baseHipsY = 0.91;
    const costume = findCatalogCostume(options.costumeId) ?? {
      id: options.costumeId,
      titleEn: "Default Outfit",
      titleId: "Pakaian Standar",
      torsoRole: "fabric" as const,
      legsRole: "fabric" as const,
      torsoTintHex: 0x334155,
      legsTintHex: 0x1e293b,
      tags: [],
    };

    const buildScaleXZ =
      options.bodyBuild === "slim" ? 0.91 : options.bodyBuild === "stocky" ? 1.14 : 1.0;

    const isCrashDummy = options.costumeId === "crash-test-suit";
    const isLabCoat = options.costumeId === "lab-coat-1940";
    const isHooded =
      options.costumeId === "casual-hoodie" || options.costumeId === "maritime-parka";
    const isEvaSuit = options.costumeId === "astronaut-eva";

    const skinMat = pool.track(
      options.stylePack.createMaterial(
        isCrashDummy ? "paper" : "skin",
        isCrashDummy ? { tintHex: 0xf1f5f9 } : { tintHex: 0xebb99a },
        options.styleParams,
      ),
    );
    const torsoMat = pool.track(
      options.stylePack.createMaterial(
        costume.torsoRole,
        { tintHex: costume.torsoTintHex },
        options.styleParams,
      ),
    );
    const shirtMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        { tintHex: isLabCoat ? 0x1e3a5f : isCrashDummy ? 0x0f172a : 0xf8fafc },
        options.styleParams,
      ),
    );
    const tieOrAccentMat = pool.track(
      options.stylePack.createMaterial(
        isCrashDummy ? "emissive" : "fabric",
        {
          tintHex: isCrashDummy
            ? 0xff4d00
            : isLabCoat
              ? 0xb45309
              : isEvaSuit
                ? 0x0284c7
                : 0xd97706,
        },
        options.styleParams,
      ),
    );
    const legsMat = pool.track(
      options.stylePack.createMaterial(
        costume.legsRole,
        { tintHex: costume.legsTintHex },
        options.styleParams,
      ),
    );
    const jointMat = pool.track(
      options.stylePack.createMaterial("metal", { tintHex: 0x1e293b }, options.styleParams),
    );
    const scleraMat = pool.track(
      options.stylePack.createMaterial("paper", { tintHex: 0xffffff }, options.styleParams),
    );
    const pupilMat = pool.track(
      options.stylePack.createMaterial("metal", { tintHex: 0x090d16 }, options.styleParams),
    );
    const hairMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        {
          tintHex:
            this.actorHash % 3 === 0 ? 0x26211f : this.actorHash % 3 === 1 ? 0x4a2511 : 0x3b2a1e,
        },
        options.styleParams,
      ),
    );
    const mouthCavityMat = pool.track(
      options.stylePack.createMaterial("fabric", { tintHex: 0x42141c }, options.styleParams),
    );
    const visorMat = pool.track(
      options.stylePack.createMaterial(
        "glass",
        { tintHex: isEvaSuit ? 0xf59e0b : 0x38bdf8, opacity: 0.78 },
        options.styleParams,
      ),
    );
    const soleMat = pool.track(
      options.stylePack.createMaterial("paper", { tintHex: 0xe2e8f0 }, options.styleParams),
    );

    this.hips = new THREE.Group();
    this.hips.position.set(0, this.baseHipsY, 0);
    this.root.add(this.hips);

    const pelvisMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.118 * buildScaleXZ, 0.05, 8, 16)),
      legsMat,
    );
    pelvisMesh.scale.set(1.14, 0.9, 0.8);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hips.add(pelvisMesh);

    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.08, 0);
    this.hips.add(this.chest);

    const torsoMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.152 * buildScaleXZ, 0.225, 10, 20)),
      torsoMat,
    );
    torsoMesh.scale.set(1.15, 1.0, 0.78);
    torsoMesh.position.set(0, 0.22, 0);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chest.add(torsoMesh);

    if (costume.hasCoatSkirt) {
      this.coatSkirtPivot = new THREE.Group();
      this.coatSkirtPivot.position.set(0, 0.08, 0);
      this.chest.add(this.coatSkirtPivot);

      const coatSkirt = new THREE.Mesh(
        pool.track(
          new THREE.CylinderGeometry(0.158 * buildScaleXZ, 0.205 * buildScaleXZ, 0.27, 22),
        ),
        torsoMat,
      );
      coatSkirt.scale.set(1.15, 1, 0.85);
      coatSkirt.position.set(0, -0.13, 0);
      coatSkirt.castShadow = true;
      this.coatSkirtPivot.add(coatSkirt);
    } else {
      this.coatSkirtPivot = null;
    }

    if (isLabCoat || isCrashDummy) {
      const pocket = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.052, 0.058, 0.02)),
        isCrashDummy ? tieOrAccentMat : shirtMat,
      );
      pocket.position.set(0.088 * buildScaleXZ, 0.27, 0.119 * buildScaleXZ);
      this.chest.add(pocket);
    }

    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.425, 0);
    this.chest.add(this.neck);

    const neckMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.046, 0.046, 8, 14)),
      isCrashDummy ? jointMat : skinMat,
    );
    neckMesh.position.set(0, 0.044, 0);
    this.neck.add(neckMesh);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.082, 0);
    this.neck.add(this.head);

    const cranium = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.118, 0.046, 16, 26)),
      skinMat,
    );
    cranium.scale.set(1.02, 0.98, 0.97);
    cranium.position.set(0, 0.128, 0);
    cranium.castShadow = true;
    cranium.receiveShadow = true;
    this.head.add(cranium);

    const scleraGeo = pool.track(new THREE.SphereGeometry(0.024, 14, 12));
    const pupilGeo = pool.track(new THREE.SphereGeometry(0.012, 10, 10));
    const eyelidGeo = pool.track(
      new THREE.SphereGeometry(0.026, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    );
    const browGeo = pool.track(new THREE.CapsuleGeometry(0.0065, 0.032, 6, 10));

    const buildEye = (side: -1 | 1) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.038, 0.134, 0.104);

      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.scale.set(0.95, 1.1, 0.48);
      eyeGroup.add(sclera);

      const pupilPivot = new THREE.Group();
      eyeGroup.add(pupilPivot);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.scale.set(0.95, 1.08, 0.52);
      pupil.position.set(0, -0.001, 0.01);
      pupilPivot.add(pupil);

      const eyelid = new THREE.Mesh(eyelidGeo, skinMat);
      eyelid.scale.set(0.98, 1.14, 0.56);
      eyelid.rotation.x = -1.18;
      eyeGroup.add(eyelid);

      this.head.add(eyeGroup);

      const brow = new THREE.Mesh(browGeo, hairMat);
      brow.rotation.z = Math.PI * 0.5;
      brow.position.set(side * 0.04, 0.168, 0.11);
      this.head.add(brow);
      return { brow, eyelid, pupilPivot };
    };

    const eyeL = buildEye(-1);
    const eyeR = buildEye(1);
    this.browL = eyeL.brow;
    this.browR = eyeR.brow;
    this.eyelidL = eyeL.eyelid;
    this.eyelidR = eyeR.eyelid;
    this.pupilPivotL = eyeL.pupilPivot;
    this.pupilPivotR = eyeR.pupilPivot;

    if (costume.hasHelmetVisor) {
      const visor = new THREE.Mesh(
        pool.track(
          new THREE.CylinderGeometry(
            0.128,
            0.128,
            0.066,
            22,
            1,
            false,
            -Math.PI * 0.36,
            Math.PI * 0.72,
          ),
        ),
        visorMat,
      );
      visor.position.set(0, 0.134, 0.008);
      this.head.add(visor);
      this.hairSweepPivot = null;
    } else {
      const hairCrown = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.125, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56)),
        hairMat,
      );
      hairCrown.position.set(0, 0.146, -0.01);
      hairCrown.rotation.x = -0.24;
      hairCrown.castShadow = true;
      this.head.add(hairCrown);
      this.hairSweepPivot = null;
    }

    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.081, 0.058);
    this.head.add(this.jaw);

    this.mouthMark = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.008, 0.022, 6, 12)),
      mouthCavityMat,
    );
    this.mouthMark.rotation.z = Math.PI * 0.5;
    this.mouthMark.position.set(0, 0, 0.056);
    this.mouthMark.scale.set(1, 0.44, 0.5);
    this.jaw.add(this.mouthMark);

    const jointBallGeo = pool.track(new THREE.SphereGeometry(0.042 * buildScaleXZ, 12, 10));
    const upperArmGeo = pool.track(new THREE.CapsuleGeometry(0.04, 0.18, 8, 14));
    const foreArmGeo = pool.track(new THREE.CapsuleGeometry(0.035, 0.16, 8, 14));
    const palmGeo = pool.track(new THREE.SphereGeometry(0.038, 12, 10));

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (0.188 * buildScaleXZ), 0.36, 0);
      this.chest.add(shoulder);
      shoulder.add(new THREE.Mesh(jointBallGeo, torsoMat));

      const upper = new THREE.Mesh(upperArmGeo, torsoMat);
      upper.position.set(0, -0.125, 0);
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.245, 0);
      shoulder.add(elbow);

      const fore = new THREE.Mesh(foreArmGeo, isLabCoat || isHooded ? torsoMat : skinMat);
      fore.position.set(0, -0.115, 0);
      fore.castShadow = true;
      elbow.add(fore);

      const hand = new THREE.Mesh(palmGeo, skinMat);
      hand.position.set(0, -0.24, 0.006);
      elbow.add(hand);

      const gripSocket = new THREE.Group();
      gripSocket.position.set(0, -0.25, 0.042);
      elbow.add(gripSocket);
      return { shoulder, elbow, gripSocket };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.shoulderL = leftArm.shoulder;
    this.elbowL = leftArm.elbow;
    this.gripSocketL = leftArm.gripSocket;
    this.shoulderR = rightArm.shoulder;
    this.elbowR = rightArm.elbow;
    this.gripSocketR = rightArm.gripSocket;

    const thighGeo = pool.track(new THREE.CapsuleGeometry(0.052 * buildScaleXZ, 0.305, 8, 14));
    const calfGeo = pool.track(new THREE.CapsuleGeometry(0.044 * buildScaleXZ, 0.315, 8, 14));
    const bootUpperGeo = pool.track(new THREE.CapsuleGeometry(0.048, 0.088, 8, 14));
    const bootSoleGeo = pool.track(new THREE.BoxGeometry(0.104, 0.024, 0.2));

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.09 * buildScaleXZ, -0.04, 0);
      this.hips.add(hip);

      const thigh = new THREE.Mesh(thighGeo, legsMat);
      thigh.position.set(0, -0.208, 0);
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.415, 0);
      hip.add(knee);

      const calf = new THREE.Mesh(calfGeo, legsMat);
      calf.position.set(0, -0.208, 0);
      calf.castShadow = true;
      knee.add(calf);

      const boot = new THREE.Mesh(bootUpperGeo, jointMat);
      boot.rotation.x = Math.PI * 0.5;
      boot.position.set(0, -0.416, 0.036);
      knee.add(boot);

      const sole = new THREE.Mesh(bootSoleGeo, soleMat);
      sole.position.set(0, -0.442, 0.036);
      knee.add(sole);
      return { hip, knee };
    };

    const legL = buildLeg(-1);
    const legR = buildLeg(1);
    this.hipL = legL.hip;
    this.kneeL = legL.knee;
    this.hipR = legR.hip;
    this.kneeR = legR.knee;
  }

  private computeClipJointPose(
    rawClip: string,
    clipLocalSec: number,
    timeSec: number,
    isSeated: boolean,
    walkDistanceM?: number,
  ): RigJointPose {
    return MehanRig.computePoseForHash(
      this.actorHash,
      this.baseHipsY,
      rawClip,
      clipLocalSec,
      timeSec,
      isSeated,
      this.root.position.y,
      walkDistanceM,
    );
  }

  static computePoseForHash(
    actorHash: number,
    baseHipsY: number,
    rawClip: string,
    clipLocalSec: number,
    timeSec: number,
    isSeated: boolean,
    rootWorldY = 0,
    walkDistanceM?: number,
  ): RigJointPose {
    const t = timeSec;
    const clipId = resolveCharacterMotionClipId(rawClip, { isSeated });
    const breathe = deterministicWave(t, actorHash, 0.38, 1);
    const sway = deterministicWave(t, actorHash, 0.24, 2);
    const swayLag = deterministicWave(t - 0.08, actorHash, 0.24, 2);

    const p: RigJointPose = {
      hipsPosX: sway * 0.008,
      hipsPosY: baseHipsY + breathe * 0.009,
      hipsPosZ: 0,
      hipsRotX: 0,
      hipsRotY: sway * 0.035,
      hipsRotZ: -0.025,
      chestRotX: 0.045 + breathe * 0.03,
      chestRotY: 0.06 + swayLag * 0.045,
      chestRotZ: 0.03,
      neckRotX: 0,
      neckRotY: 0,
      neckRotZ: 0,
      headRotX: -0.032 - breathe * 0.015,
      headRotY: -0.04 + swayLag * 0.05,
      headRotZ: -0.018,
      shoulderLRotX: 0.04,
      shoulderLRotY: 0.08,
      shoulderLRotZ: -0.15 - breathe * 0.018,
      elbowLRotX: -0.18,
      elbowLRotY: 0,
      elbowLRotZ: 0,
      shoulderRRotX: 0.02,
      shoulderRRotY: -0.08,
      shoulderRRotZ: 0.15 + breathe * 0.018,
      elbowRRotX: -0.16,
      elbowRRotY: 0,
      elbowRRotZ: 0,
      hipLRotX: -0.025,
      hipLRotY: 0,
      hipLRotZ: -0.046,
      kneeLRotX: 0.045,
      hipRRotX: 0.025,
      hipRRotY: 0,
      hipRRotZ: 0.046,
      kneeRRotX: 0.025,
      browLRotZ: Math.PI * 0.5 + 0.04,
      browRRotZ: Math.PI * 0.5 - 0.04,
      expressionLidBias: 0,
      forceOpenMouth01: 0,
    };

    const pHips = evaluateAction3Phase(clipLocalSec, 0.0);
    const pChest = evaluateAction3Phase(clipLocalSec, 0.035);
    const pHead = evaluateAction3Phase(clipLocalSec, 0.065);
    const pArm = evaluateAction3Phase(clipLocalSec, 0.075);
    const pForearm = evaluateAction3Phase(clipLocalSec, 0.105);

    const applySeatedLegs = () => {
      const targetWorldHipsY = 0.49 + breathe * 0.005;
      p.hipsPosY = Math.max(0.03, targetWorldHipsY - Math.max(0, rootWorldY));
      p.hipsPosX = 0;
      p.hipsRotX = 0;
      p.hipsRotZ = 0;
      p.hipLRotX = -1.52;
      p.hipLRotY = 0;
      p.hipLRotZ = -0.06;
      p.kneeLRotX = 1.5;
      p.hipRRotX = -1.52;
      p.hipRRotY = 0;
      p.hipRRotZ = 0.06;
      p.kneeRRotX = 1.5;
    };

    switch (clipId) {
      // =====================================================================
      // 1. LOCOMOTION & STANCE (14 Presets)
      // =====================================================================
      case "idle":
        break;
      case "idle_relaxed": {
        p.hipsPosX = 0.035 + sway * 0.01;
        p.hipsRotZ = -0.07 * pHips;
        p.chestRotZ = 0.075 * pChest;
        p.chestRotX = -0.02 + breathe * 0.03;
        p.shoulderLRotX = 0.08 * pArm;
        p.shoulderLRotZ = -0.24 * pArm;
        p.elbowLRotX = -0.36 * pForearm;
        p.shoulderRRotZ = 0.19;
        p.headRotZ = 0.04 * pHead;
        break;
      }
      case "idle_attentive": {
        p.hipsRotZ = 0;
        p.chestRotX = 0.07 * pChest + breathe * 0.02;
        p.chestRotY = 0;
        p.headRotX = -0.04 * pHead;
        p.shoulderLRotX = -0.22 * pArm;
        p.elbowLRotX = -0.58 * pForearm;
        p.shoulderRRotX = -0.22 * pArm;
        p.elbowRRotX = -0.58 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.08 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.08 * pHead;
        break;
      }
      case "idle_arms_crossed": {
        p.chestRotX = -0.03 * pChest + breathe * 0.02;
        p.shoulderLRotX = -0.78 * pArm;
        p.shoulderLRotY = -0.32 * pArm;
        p.shoulderLRotZ = 0.18 * pArm;
        p.elbowLRotX = -1.42 * pForearm;
        p.shoulderRRotX = -0.82 * pArm;
        p.shoulderRRotY = 0.32 * pArm;
        p.shoulderRRotZ = -0.18 * pArm;
        p.elbowRRotX = -1.46 * pForearm;
        p.headRotY = 0.06 * pHead;
        p.browLRotZ = Math.PI * 0.5 - 0.06 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.12 * pHead;
        break;
      }
      case "walk":
      case "walk_casual":
      case "walk_confident":
      case "walk_hurry": {
        const freq =
          clipId === "walk_casual"
            ? 4.6
            : clipId === "walk_hurry"
              ? 8.2
              : clipId === "walk_confident"
                ? 5.8
                : 6.2;
        const amp =
          clipId === "walk_casual"
            ? 0.42
            : clipId === "walk_hurry"
              ? 0.66
              : clipId === "walk_confident"
                ? 0.62
                : 0.56;
        const walkPhase =
          walkDistanceM !== undefined && Number.isFinite(walkDistanceM)
            ? walkDistanceM * 5.2
            : t * freq;
        const stride = Math.sin(walkPhase);
        const strideLag = Math.sin(walkPhase - 0.32);
        p.hipLRotX = stride * amp;
        p.kneeLRotX = Math.max(0.06, -stride * (amp * 1.14));
        p.hipRRotX = -stride * amp;
        p.kneeRRotX = Math.max(0.06, stride * (amp * 1.14));
        p.shoulderLRotX = -strideLag * (amp * 0.86);
        p.elbowLRotX = -0.36 - Math.max(0, -strideLag) * 0.36;
        p.shoulderRRotX = strideLag * (amp * 0.86);
        p.elbowRRotX = -0.36 - Math.max(0, strideLag) * 0.36;
        p.hipsPosY = baseHipsY + Math.abs(Math.cos(walkPhase)) * 0.036;
        p.chestRotX = clipId === "walk_hurry" ? 0.18 : clipId === "walk_confident" ? -0.02 : 0.085;
        p.chestRotY = strideLag * 0.11;
        p.headRotX = clipId === "walk_confident" ? -0.06 : -0.04;
        break;
      }
      case "walk_sneak": {
        const freq = 3.8;
        const stride = Math.sin(t * freq);
        p.hipsPosY = baseHipsY - 0.11 + Math.abs(Math.cos(t * freq)) * 0.045;
        p.chestRotX = 0.28;
        p.headRotX = -0.18;
        p.headRotY = Math.sin(t * 2.1) * 0.24;
        p.hipLRotX = -0.25 + stride * 0.46;
        p.kneeLRotX = 0.48 + Math.max(0, -stride) * 0.45;
        p.hipRRotX = -0.25 - stride * 0.46;
        p.kneeRRotX = 0.48 + Math.max(0, stride) * 0.45;
        p.shoulderLRotX = -0.58 - stride * 0.18;
        p.elbowLRotX = -1.12;
        p.shoulderRRotX = -0.58 + stride * 0.18;
        p.elbowRRotX = -1.12;
        break;
      }
      case "run_jog":
      case "run_sprint": {
        const isSprint = clipId === "run_sprint";
        const freq = isSprint ? 12.6 : 9.4;
        const amp = isSprint ? 0.92 : 0.72;
        const stride = Math.sin(t * freq);
        const strideLag = Math.sin(t * freq - 0.25);
        p.hipsPosY = baseHipsY - 0.03 + Math.abs(Math.cos(t * freq)) * (isSprint ? 0.075 : 0.055);
        p.chestRotX = isSprint ? 0.32 : 0.19;
        p.chestRotY = strideLag * 0.18;
        p.headRotX = isSprint ? -0.16 : -0.09;
        p.hipLRotX = stride * amp;
        p.kneeLRotX = 0.18 + Math.max(0, -stride) * 1.15;
        p.hipRRotX = -stride * amp;
        p.kneeRRotX = 0.18 + Math.max(0, stride) * 1.15;
        p.shoulderLRotX = -0.2 - strideLag * (amp * 0.95);
        p.elbowLRotX = -1.18;
        p.shoulderRRotX = -0.2 + strideLag * (amp * 0.95);
        p.elbowRRotX = -1.18;
        break;
      }
      case "jump_hop": {
        const cyc = (clipLocalSec * 1.35) % 1;
        const air = cyc < 0.22 ? 0 : cyc < 0.74 ? Math.sin(((cyc - 0.22) / 0.52) * Math.PI) : 0;
        const crouch = cyc < 0.22 ? Math.sin((cyc / 0.22) * Math.PI) : cyc >= 0.74 ? Math.sin(((cyc - 0.74) / 0.26) * Math.PI) * 0.6 : 0;
        p.hipsPosY = baseHipsY + air * 0.24 - crouch * 0.11;
        p.hipLRotX = -crouch * 0.52 - air * 0.28;
        p.kneeLRotX = crouch * 0.95 + air * 0.55;
        p.hipRRotX = -crouch * 0.52 - air * 0.28;
        p.kneeRRotX = crouch * 0.95 + air * 0.55;
        p.shoulderLRotX = -2.1 * air + crouch * 0.35;
        p.shoulderLRotZ = -0.34;
        p.elbowLRotX = -0.45;
        p.shoulderRRotX = -2.1 * air + crouch * 0.35;
        p.shoulderRRotZ = 0.34;
        p.elbowRRotX = -0.45;
        p.chestRotX = crouch * 0.22 - air * 0.1;
        break;
      }
      case "dramatic_turn": {
        p.hipsRotY = pHips * 0.48;
        p.chestRotY = pChest * 0.24;
        p.headRotY = pHead * 0.3;
        p.shoulderRRotX = -0.38 * pArm;
        p.shoulderRRotY = -0.1;
        p.shoulderRRotZ = 0.2;
        p.elbowRRotX = -0.64 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.18 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      case "step_back": {
        const recoil = settleDirector(clipLocalSec, 3.8, 4.5);
        p.hipsPosZ = -0.14 * pHips;
        p.hipsPosY = baseHipsY - 0.04 * pHips;
        p.chestRotX = -0.12 * pChest - recoil * 0.05;
        p.hipLRotX = -0.34 * pHips;
        p.kneeLRotX = 0.42 * pHips;
        p.hipRRotX = 0.18 * pHips;
        p.kneeRRotX = 0.18 * pHips;
        p.shoulderLRotX = -0.78 * pArm;
        p.elbowLRotX = -0.82 * pForearm;
        p.shoulderRRotX = -0.78 * pArm;
        p.elbowRRotX = -0.82 * pForearm;
        break;
      }

      // =====================================================================
      // 2. DAILY LIFE & PROP INTERACTION (18 Presets)
      // =====================================================================
      case "sit":
      case "sit_relax":
      case "sit_work": {
        applySeatedLegs();
        if (clipId === "sit_work") {
          const typeOscL = Math.sin(t * 11.5) * 0.07;
          const typeOscR = Math.cos(t * 12.8) * 0.07;
          p.chestRotX = 0.14;
          p.chestRotY = sway * 0.02;
          p.chestRotZ = 0;
          p.headRotX = 0.18;
          p.headRotY = sway * 0.04;
          p.headRotZ = 0;
          p.shoulderLRotX = -0.78;
          p.shoulderLRotY = 0.16;
          p.shoulderLRotZ = 0.08;
          p.elbowLRotX = -0.82 + typeOscL;
          p.shoulderRRotX = -0.78;
          p.shoulderRRotY = -0.16;
          p.shoulderRRotZ = -0.08;
          p.elbowRRotX = -0.82 + typeOscR;
        } else if (clipId === "sit_relax") {
          p.chestRotX = -0.16;
          p.chestRotY = sway * 0.03;
          p.chestRotZ = 0.04;
          p.headRotX = -0.06;
          p.headRotZ = 0.04;
          p.shoulderLRotX = -0.18;
          p.shoulderLRotZ = -0.22;
          p.elbowLRotX = -0.75;
          p.shoulderRRotX = -0.18;
          p.shoulderRRotZ = 0.22;
          p.elbowRRotX = -0.75;
        } else {
          p.chestRotX = -0.04;
          p.chestRotY = sway * 0.03;
          p.chestRotZ = 0;
          p.shoulderLRotX = -0.32;
          p.shoulderLRotY = 0.08;
          p.shoulderLRotZ = -0.16;
          p.elbowLRotX = -0.85;
          p.shoulderRRotX = -0.32;
          p.shoulderRRotY = -0.08;
          p.shoulderRRotZ = 0.16;
          p.elbowRRotX = -0.85;
        }
        break;
      }
      case "write_notes": {
        const scribble = Math.sin(t * 13.5) * 0.065;
        p.chestRotX = 0.18 * pChest;
        p.headRotX = 0.24 * pHead;
        p.headRotY = 0.08 + Math.sin(t * 3.2) * 0.04;
        p.shoulderLRotX = -0.68 * pArm;
        p.shoulderLRotY = -0.22 * pArm;
        p.elbowLRotX = -0.92 * pForearm;
        p.shoulderRRotX = -0.76 * pArm;
        p.shoulderRRotY = 0.18 * pArm + scribble;
        p.elbowRRotX = (-0.98 + scribble * 0.6) * pForearm;
        break;
      }
      case "read_book": {
        const scan = Math.sin(t * 1.9) * 0.08;
        p.chestRotX = 0.1 * pChest;
        p.headRotX = 0.22 * pHead;
        p.headRotY = scan;
        p.shoulderLRotX = -0.72 * pArm;
        p.shoulderLRotY = -0.2 * pArm;
        p.elbowLRotX = -1.08 * pForearm;
        p.shoulderRRotX = -0.72 * pArm;
        p.shoulderRRotY = 0.2 * pArm;
        p.elbowRRotX = -1.08 * pForearm;
        p.expressionLidBias = 0.08 * pHead;
        break;
      }
      case "phone_scroll": {
        const swipe = Math.max(0, Math.sin(t * 4.4)) * 0.11;
        p.chestRotX = 0.11 * pChest;
        p.headRotX = 0.26 * pHead;
        p.shoulderLRotX = -0.72 * pArm;
        p.shoulderLRotY = -0.24 * pArm;
        p.elbowLRotX = -1.18 * pForearm;
        p.shoulderRRotX = (-0.78 - swipe * 0.35) * pArm;
        p.shoulderRRotY = 0.22 * pArm;
        p.elbowRRotX = (-1.12 - swipe) * pForearm;
        break;
      }
      case "phone_call": {
        p.chestRotZ = 0.04 * pChest;
        p.headRotZ = -0.08 * pHead;
        p.headRotY = -0.08 * pHead + sway * 0.04;
        p.shoulderRRotX = -1.18 * pArm;
        p.shoulderRRotY = 0.32 * pArm;
        p.shoulderRRotZ = -0.22 * pArm;
        p.elbowRRotX = -1.68 * pForearm;
        p.shoulderLRotX = -0.18 * pArm;
        p.elbowLRotX = -0.45 * pForearm;
        break;
      }
      case "drink_sip": {
        const sip = 0.5 - 0.5 * Math.cos(Math.min(1, (clipLocalSec * 0.55) % 1) * Math.PI * 2);
        p.chestRotX = -0.04 * sip * pChest;
        p.headRotX = -0.16 * sip * pHead;
        p.shoulderRRotX = (-0.65 - 0.58 * sip) * pArm;
        p.shoulderRRotY = 0.26 * pArm;
        p.elbowRRotX = (-0.95 - 0.65 * sip) * pForearm;
        p.expressionLidBias = 0.22 * sip;
        break;
      }
      case "eat_bite": {
        const bite = 0.5 - 0.5 * Math.cos(Math.min(1, (clipLocalSec * 0.65) % 1) * Math.PI * 2);
        p.headRotX = (0.08 - 0.14 * bite) * pHead;
        p.shoulderRRotX = (-0.68 - 0.52 * bite) * pArm;
        p.shoulderRRotY = 0.28 * pArm;
        p.elbowRRotX = (-0.98 - 0.62 * bite) * pForearm;
        p.shoulderLRotX = -0.52 * pArm;
        p.elbowLRotX = -0.86 * pForearm;
        p.forceOpenMouth01 = bite > 0.7 ? 0.55 : Math.abs(Math.sin(t * 9.0)) * 0.22;
        break;
      }
      case "cook_stir": {
        const stirX = Math.sin(t * 5.6) * 0.16;
        const stirY = Math.cos(t * 5.6) * 0.16;
        p.chestRotX = 0.12 * pChest;
        p.headRotX = 0.16 * pHead;
        p.shoulderRRotX = (-0.78 + stirX) * pArm;
        p.shoulderRRotY = (0.12 + stirY) * pArm;
        p.elbowRRotX = -0.82 * pForearm;
        p.shoulderLRotX = -0.58 * pArm;
        p.shoulderLRotY = -0.18 * pArm;
        p.elbowLRotX = -0.88 * pForearm;
        break;
      }
      case "hold_inspect":
      case "carry": {
        p.chestRotX += 0.09 * pChest;
        p.shoulderRRotX = -0.76 * pArm;
        p.shoulderRRotY = 0.24 * pArm;
        p.shoulderRRotZ = -0.08;
        p.elbowRRotX = -0.96 * pForearm;
        p.shoulderLRotX = -0.62 * pArm;
        p.shoulderLRotY = -0.22 * pArm;
        p.shoulderLRotZ = 0.08;
        p.elbowLRotX = -0.88 * pForearm;
        p.headRotX = (clipId === "carry" ? 0.04 : 0.2) * pHead;
        p.browLRotZ = Math.PI * 0.5 - 0.12 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.12 * pHead;
        p.expressionLidBias = 0.1 * pHead;
        break;
      }
      case "pick_up": {
        const reach = Math.sin(Math.min(1, clipLocalSec / 1.2) * Math.PI);
        p.hipsPosY = baseHipsY - reach * 0.18;
        p.hipLRotX = -reach * 0.55;
        p.kneeLRotX = reach * 0.92;
        p.hipRRotX = -reach * 0.48;
        p.kneeRRotX = reach * 0.85;
        p.chestRotX = 0.08 + reach * 0.52;
        p.headRotX = 0.12 + reach * 0.18;
        p.shoulderRRotX = -0.35 - reach * 0.72;
        p.elbowRRotX = -0.32 * (1 - reach * 0.5);
        p.shoulderLRotX = -0.25 - reach * 0.45;
        p.elbowLRotX = -0.42;
        break;
      }
      case "place_down": {
        const place = Math.sin(Math.min(1, clipLocalSec / 1.1) * Math.PI);
        p.chestRotX = 0.06 + place * 0.22;
        p.headRotX = 0.16 * pHead;
        p.shoulderRRotX = (-0.72 - place * 0.26) * pArm;
        p.elbowRRotX = (-0.85 + place * 0.35) * pForearm;
        p.shoulderLRotX = (-0.64 - place * 0.22) * pArm;
        p.elbowLRotX = (-0.82 + place * 0.32) * pForearm;
        break;
      }
      case "open_pull": {
        const pull = Math.min(1, clipLocalSec / 0.85);
        const eased = pull * pull * (3 - 2 * pull);
        p.chestRotY = -0.14 + eased * 0.28;
        p.chestRotX = 0.14 * (1 - eased * 0.6);
        p.shoulderRRotX = (-1.12 + eased * 0.56) * pArm;
        p.shoulderRRotY = -0.12 * pArm;
        p.elbowRRotX = (-0.28 - eased * 0.78) * pForearm;
        break;
      }
      case "push_press": {
        const press = Math.sin(Math.min(1, clipLocalSec / 0.75) * Math.PI);
        p.chestRotX = 0.06 + press * 0.12;
        p.shoulderRRotX = (-0.96 - press * 0.32) * pArm;
        p.elbowRRotX = (-0.62 + press * 0.48) * pForearm;
        p.headRotX = 0.06 * pHead;
        break;
      }
      case "play_guitar": {
        const strum = Math.sin(t * 8.8) * 0.24;
        const groove = Math.sin(t * 4.4);
        p.hipsRotZ = groove * 0.05;
        p.chestRotZ = -groove * 0.06;
        p.headRotX = 0.08 + Math.abs(groove) * 0.07;
        // Left fret hand forward-left
        p.shoulderLRotX = -0.82 * pArm;
        p.shoulderLRotY = -0.28 * pArm;
        p.shoulderLRotZ = 0.26 * pArm;
        p.elbowLRotX = -1.15 * pForearm;
        // Right strumming hand over body
        p.shoulderRRotX = (-0.58 + strum * 0.4) * pArm;
        p.shoulderRRotY = 0.34 * pArm;
        p.elbowRRotX = (-1.12 + strum) * pForearm;
        break;
      }
      case "stretch_wake": {
        const arch = Math.sin(Math.min(1, clipLocalSec / 1.6) * Math.PI * 0.85);
        p.chestRotX = -0.18 * arch * pChest;
        p.headRotX = -0.22 * arch * pHead;
        p.shoulderLRotX = -2.65 * pArm;
        p.shoulderLRotZ = -0.32 * pArm;
        p.elbowLRotX = -0.28 * pForearm;
        p.shoulderRRotX = -2.65 * pArm;
        p.shoulderRRotZ = 0.32 * pArm;
        p.elbowRRotX = -0.28 * pForearm;
        p.expressionLidBias = 0.35 * arch;
        break;
      }

      // =====================================================================
      // 3. DIALOGUE, TEACHING & PRESENTING (14 Presets)
      // =====================================================================
      case "explain":
      case "explain_calm":
      case "explain_excited": {
        const speed = clipId === "explain_excited" ? 8.2 : clipId === "explain_calm" ? 3.2 : 5.2;
        const amp = clipId === "explain_excited" ? 0.24 : clipId === "explain_calm" ? 0.065 : 0.12;
        const beatHand = Math.sin(t * speed) * amp;
        p.chestRotX += (clipId === "explain_excited" ? 0.12 : 0.07) * pChest;
        p.shoulderRRotX = (-0.72 + beatHand) * pArm;
        p.shoulderRRotY = -0.22 * pArm;
        p.shoulderRRotZ = 0.22;
        p.elbowRRotX = -0.88 * pForearm;
        p.shoulderLRotX = (-0.58 - beatHand) * pArm;
        p.shoulderLRotY = 0.2 * pArm;
        p.shoulderLRotZ = -0.22;
        p.elbowLRotX = -0.82 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.1 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.12 * pHead;
        if (clipId === "explain_excited") {
          p.hipsPosY += Math.abs(Math.sin(t * 5.5)) * 0.022;
        }
        break;
      }
      case "point_camera":
      case "point_prop": {
        const sideBias = clipId === "point_prop" ? -0.46 : -0.16;
        p.hipsRotY -= pHips * 0.09;
        p.chestRotY = -0.16 * pChest;
        p.chestRotX += 0.06 * pChest;
        p.headRotX = -0.05 * pHead;
        p.shoulderRRotX = -1.24 * pArm;
        p.shoulderRRotY = sideBias * pArm;
        p.shoulderRRotZ = 0.16;
        p.elbowRRotX = -0.22 * pForearm;
        p.shoulderLRotX = 0.12 * pArm;
        p.shoulderLRotY = 0.08;
        p.shoulderLRotZ = -0.2;
        p.elbowLRotX = -0.38 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.14 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.2 * pHead;
        break;
      }
      case "point_up_idea": {
        const hop = settleDirector(clipLocalSec, 4.0, 5.2);
        p.hipsPosY += Math.max(0, hop) * 0.038;
        p.chestRotX = -0.06 * pChest;
        p.headRotX = -0.1 * pHead;
        p.shoulderRRotX = -2.35 * pArm;
        p.shoulderRRotZ = 0.22;
        p.elbowRRotX = -0.32 * pForearm;
        p.shoulderLRotX = -0.28 * pArm;
        p.shoulderLRotZ = -0.2;
        p.elbowLRotX = -0.78 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.22 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.22 * pHead;
        break;
      }
      case "present_board": {
        const sweep = Math.sin(t * 2.8) * 0.22;
        p.hipsRotY = -0.18 * pHips;
        p.chestRotY = -0.22 * pChest;
        p.headRotY = 0.18 * pHead;
        p.shoulderRRotX = (-1.18 + sweep * 0.5) * pArm;
        p.shoulderRRotY = (-0.52 + sweep) * pArm;
        p.shoulderRRotZ = 0.26 * pArm;
        p.elbowRRotX = -0.36 * pForearm;
        p.shoulderLRotX = -0.24 * pArm;
        p.shoulderLRotZ = -0.18;
        p.elbowLRotX = -0.62 * pForearm;
        break;
      }
      case "count_list": {
        const tap = Math.abs(Math.sin(t * 4.8)) * 0.24;
        p.chestRotX = 0.08 * pChest;
        p.shoulderLRotX = -0.76 * pArm;
        p.shoulderLRotY = -0.18 * pArm;
        p.elbowLRotX = -1.04 * pForearm;
        p.shoulderRRotX = (-0.88 - tap) * pArm;
        p.shoulderRRotY = 0.26 * pArm;
        p.elbowRRotX = (-1.12 + tap * 0.6) * pForearm;
        p.headRotX = 0.06 + tap * 0.18;
        break;
      }
      case "compare_weigh": {
        const scale = Math.sin(t * 3.4) * 0.22;
        p.chestRotZ = scale * 0.18 * pChest;
        p.headRotZ = -scale * 0.22 * pHead;
        p.shoulderLRotX = (-0.72 + scale) * pArm;
        p.shoulderLRotZ = -0.28 * pArm;
        p.elbowLRotX = -0.92 * pForearm;
        p.shoulderRRotX = (-0.72 - scale) * pArm;
        p.shoulderRRotZ = 0.28 * pArm;
        p.elbowRRotX = -0.92 * pForearm;
        break;
      }
      case "welcome_open": {
        p.chestRotX = -0.05 * pChest;
        p.shoulderLRotX = -0.78 * pArm;
        p.shoulderLRotY = 0.36 * pArm;
        p.shoulderLRotZ = -0.46 * pArm;
        p.elbowLRotX = -0.45 * pForearm;
        p.shoulderRRotX = -0.78 * pArm;
        p.shoulderRRotY = -0.36 * pArm;
        p.shoulderRRotZ = 0.46 * pArm;
        p.elbowRRotX = -0.45 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.14 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.14 * pHead;
        break;
      }
      case "wave":
      case "celebrate": {
        const waveOsc = Math.sin(t * 8.5) * 0.24;
        p.hipsPosY += clipId === "celebrate" ? Math.abs(Math.sin(t * 6.5)) * 0.048 : 0;
        p.shoulderRRotX = -2.55 * pArm;
        p.shoulderRRotY = 0;
        p.shoulderRRotZ = 0.34 + waveOsc;
        p.elbowRRotX = -0.35 + waveOsc * 0.4;
        if (clipId === "celebrate") {
          p.shoulderLRotX = -2.5 * pArm;
          p.shoulderLRotY = 0;
          p.shoulderLRotZ = -0.34 - waveOsc;
          p.elbowLRotX = -0.35 - waveOsc * 0.4;
          p.chestRotX = -0.08 * pChest;
        }
        p.browLRotZ = Math.PI * 0.5 - 0.18 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      case "nod": {
        const nodOsc = Math.sin(Math.min(1.2, clipLocalSec) * Math.PI * 3.3);
        p.headRotX = nodOsc * 0.22;
        p.chestRotX += nodOsc * 0.05;
        p.shoulderRRotX = -0.42 * pArm;
        p.shoulderRRotY = -0.1;
        p.shoulderRRotZ = -0.14;
        p.elbowRRotX = -0.72 * pForearm;
        break;
      }
      case "head_shake_no": {
        const shakeOsc = Math.sin(Math.min(1.3, clipLocalSec) * Math.PI * 3.8);
        p.headRotY = shakeOsc * 0.34;
        p.shoulderLRotX = -0.56 * pArm;
        p.elbowLRotX = -0.88 * pForearm;
        p.shoulderRRotX = -0.62 * pArm;
        p.shoulderRRotZ = -0.12 + shakeOsc * 0.14;
        p.elbowRRotX = -0.98 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.12 * pHead;
        p.browRRotZ = Math.PI * 0.5 - 0.12 * pHead;
        break;
      }
      case "listen_tilt": {
        p.chestRotX = 0.06 * pChest;
        p.headRotZ = 0.16 * pHead;
        p.headRotY = 0.08 * pHead;
        p.shoulderRRotX = -0.26 * pArm;
        p.elbowRRotX = -0.58 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.12 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.12 * pHead;
        break;
      }

      // =====================================================================
      // 4. EMOTION, ACTING & REACTION (18 Presets)
      // =====================================================================
      case "think": {
        p.hipsRotZ = -0.05 * pHips;
        p.chestRotZ = 0.06 * pChest;
        p.headRotX = 0.08 * pHead;
        p.headRotY = 0.12 * pHead;
        p.headRotZ = 0.09 * pHead;
        p.shoulderRRotX = -0.98 * pArm;
        p.shoulderRRotY = 0.25 * pArm;
        p.shoulderRRotZ = -0.08;
        p.elbowRRotX = -1.55 * pForearm;
        p.shoulderLRotX = 0.1 * pArm;
        p.shoulderLRotY = 0.08;
        p.shoulderLRotZ = -0.24 * pArm;
        p.elbowLRotX = -0.45 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.08 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.24 * pHead;
        break;
      }
      case "confused_scratch": {
        const scratch = Math.sin(t * 9.5) * 0.09;
        p.headRotZ = -0.15 * pHead;
        p.headRotY = 0.1 * pHead;
        p.shoulderRRotX = -2.18 * pArm;
        p.shoulderRRotZ = (0.28 + scratch) * pArm;
        p.elbowRRotX = (-1.62 + scratch) * pForearm;
        p.shoulderLRotX = 0.1 * pArm;
        p.shoulderLRotZ = -0.22 * pArm;
        p.elbowLRotX = -0.45 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.18 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.22 * pHead;
        break;
      }
      case "shrug": {
        p.chestRotX = -0.04 * pChest;
        p.headRotZ = 0.13 * pHead;
        p.shoulderLRotX = -0.58 * pArm;
        p.shoulderLRotZ = -0.48 * pArm;
        p.elbowLRotX = -1.16 * pForearm;
        p.shoulderRRotX = -0.58 * pArm;
        p.shoulderRRotZ = 0.48 * pArm;
        p.elbowRRotX = -1.16 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.18 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      case "react_shock": {
        const recoil = settleDirector(clipLocalSec, 4.5, 5.0);
        p.hipsPosY += Math.max(0, recoil) * 0.055;
        p.chestRotX = -0.18 * pChest - recoil * 0.08;
        p.headRotX = -0.14 * pHead;
        p.shoulderLRotX = -1.35 * pArm;
        p.shoulderLRotY = 0.2;
        p.shoulderLRotZ = -0.38 * pArm;
        p.elbowLRotX = -0.95 * pForearm;
        p.shoulderRRotX = -1.35 * pArm;
        p.shoulderRRotY = -0.2;
        p.shoulderRRotZ = 0.38 * pArm;
        p.elbowRRotX = -0.95 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.26 * pHead;
        p.browRRotZ = Math.PI * 0.5 - 0.26 * pHead;
        p.expressionLidBias = -0.35;
        p.forceOpenMouth01 = clipLocalSec < 0.9 ? 1 : 0;
        break;
      }
      case "anxious_glance": {
        const glance = Math.sin(Math.max(0, clipLocalSec - 0.06) * 3.1) * 0.42;
        p.hipsRotY += pHips * 0.08;
        p.chestRotY = 0.065 + glance * 0.34 * pChest;
        p.headRotY = glance * pHead;
        p.shoulderRRotX = -0.54 * pArm;
        p.shoulderRRotY = -0.15;
        p.shoulderRRotZ = 0.18;
        p.elbowRRotX = -0.92 * pForearm;
        p.shoulderLRotX = -0.24 * pArm;
        p.shoulderLRotY = 0.12;
        p.shoulderLRotZ = -0.18;
        p.elbowLRotX = -0.5 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.22 * pHead;
        p.browRRotZ = Math.PI * 0.5 - 0.22 * pHead;
        p.expressionLidBias = -0.08 * pHead;
        break;
      }
      case "clap_applaud": {
        const clap = Math.abs(Math.sin(t * 10.5));
        p.chestRotX = 0.06 * pChest;
        p.headRotX = -0.04 + clap * 0.06;
        p.shoulderLRotX = -0.86 * pArm;
        p.shoulderLRotY = (-0.34 + clap * 0.28) * pArm;
        p.elbowLRotX = -1.08 * pForearm;
        p.shoulderRRotX = -0.86 * pArm;
        p.shoulderRRotY = (0.34 - clap * 0.28) * pArm;
        p.elbowRRotX = -1.08 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.15 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.15 * pHead;
        break;
      }
      case "fist_pump": {
        const pump = Math.sin(Math.min(1, clipLocalSec / 0.85) * Math.PI);
        p.hipsPosY += pump * 0.04;
        p.chestRotX = -0.08 * pChest + pump * 0.12;
        p.chestRotY = -0.14 * pChest;
        p.shoulderRRotX = (-1.65 + pump * 0.55) * pArm;
        p.shoulderRRotZ = 0.22;
        p.elbowRRotX = (-1.22 - pump * 0.35) * pForearm;
        p.shoulderLRotX = -0.35 * pArm;
        p.shoulderLRotZ = -0.18;
        p.elbowLRotX = -0.85 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.2 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.2 * pHead;
        break;
      }
      case "thumbs_up": {
        p.chestRotX = -0.03 * pChest;
        p.headRotZ = 0.06 * pHead;
        p.shoulderRRotX = -1.08 * pArm;
        p.shoulderRRotY = -0.12 * pArm;
        p.shoulderRRotZ = 0.18 * pArm;
        p.elbowRRotX = -0.58 * pForearm;
        p.shoulderLRotX = 0.08 * pArm;
        p.shoulderLRotZ = -0.2 * pArm;
        p.elbowLRotX = -0.45 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.16 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.16 * pHead;
        break;
      }
      case "laugh_chuckle": {
        const shake = Math.sin(t * 14.0) * 0.05;
        p.hipsPosY += Math.abs(shake) * 0.35;
        p.chestRotX = -0.08 + shake;
        p.headRotX = -0.12 + shake * 1.1;
        p.shoulderLRotX = -0.64 * pArm;
        p.shoulderLRotY = -0.22 * pArm;
        p.elbowLRotX = -1.25 * pForearm;
        p.shoulderRRotX = -0.64 * pArm;
        p.shoulderRRotY = 0.22 * pArm;
        p.elbowRRotX = -1.25 * pForearm;
        p.expressionLidBias = 0.42 * pHead;
        p.forceOpenMouth01 = 0.5 + Math.abs(shake) * 4.0;
        break;
      }
      case "sigh_relief": {
        const u = Math.min(1, clipLocalSec / 1.4);
        const inhale = u < 0.35 ? Math.sin((u / 0.35) * Math.PI * 0.5) : Math.cos(((u - 0.35) / 0.65) * Math.PI * 0.5);
        p.chestRotX = -0.12 * inhale + 0.14 * (1 - inhale) * pChest;
        p.headRotX = -0.08 * inhale + 0.12 * (1 - inhale);
        p.shoulderRRotX = -0.78 * inhale - 0.22 * (1 - inhale);
        p.shoulderRRotY = 0.28 * inhale;
        p.elbowRRotX = -1.32 * inhale - 0.35 * (1 - inhale);
        p.expressionLidBias = 0.38 * pHead;
        break;
      }
      case "facepalm": {
        p.chestRotX = 0.18 * pChest;
        p.headRotX = 0.26 * pHead;
        p.headRotY = -0.08 * pHead;
        p.shoulderRRotX = -1.52 * pArm;
        p.shoulderRRotY = 0.36 * pArm;
        p.elbowRRotX = -1.76 * pForearm;
        p.expressionLidBias = 0.52 * pHead;
        break;
      }
      case "sad_slump": {
        p.hipsPosY -= 0.03 * pHips;
        p.chestRotX = 0.24 * pChest;
        p.headRotX = 0.32 * pHead;
        p.shoulderLRotX = 0.16 * pArm;
        p.shoulderLRotZ = -0.12;
        p.elbowLRotX = -0.14 * pForearm;
        p.shoulderRRotX = 0.16 * pArm;
        p.shoulderRRotZ = 0.12;
        p.elbowRRotX = -0.14 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.24 * pHead;
        p.browRRotZ = Math.PI * 0.5 - 0.24 * pHead;
        p.expressionLidBias = 0.26 * pHead;
        break;
      }
      case "angry_protest": {
        const jab = Math.abs(Math.sin(t * 7.8)) * 0.22;
        p.chestRotX = 0.16 * pChest;
        p.headRotX = 0.08 * pHead;
        p.shoulderLRotX = (-0.92 - jab) * pArm;
        p.shoulderLRotZ = -0.24 * pArm;
        p.elbowLRotX = -1.12 * pForearm;
        p.shoulderRRotX = (-0.98 - jab) * pArm;
        p.shoulderRRotZ = 0.24 * pArm;
        p.elbowRRotX = -1.12 * pForearm;
        p.browLRotZ = Math.PI * 0.5 - 0.3 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.3 * pHead;
        break;
      }
      case "scared_cower": {
        const shiver = Math.sin(t * 22.0) * 0.025;
        p.hipsPosY -= 0.1 * pHips;
        p.hipLRotX = -0.32 * pHips;
        p.kneeLRotX = 0.58 * pHips;
        p.hipRRotX = -0.32 * pHips;
        p.kneeRRotX = 0.58 * pHips;
        p.chestRotX = 0.22 * pChest;
        p.headRotY = shiver;
        p.shoulderLRotX = -1.36 * pArm;
        p.shoulderLRotY = -0.26 * pArm;
        p.elbowLRotX = -1.54 * pForearm;
        p.shoulderRRotX = -1.36 * pArm;
        p.shoulderRRotY = 0.26 * pArm;
        p.elbowRRotX = -1.54 * pForearm;
        p.browLRotZ = Math.PI * 0.5 + 0.28 * pHead;
        p.browRRotZ = Math.PI * 0.5 - 0.28 * pHead;
        p.expressionLidBias = -0.25;
        break;
      }
      case "sleepy_yawn": {
        const yawn = Math.sin(Math.min(1, clipLocalSec / 1.7) * Math.PI);
        p.chestRotX = -0.1 * yawn * pChest;
        p.headRotX = -0.16 * yawn * pHead;
        p.shoulderRRotX = -1.28 * pArm;
        p.shoulderRRotY = 0.34 * pArm;
        p.elbowRRotX = -1.66 * pForearm;
        p.expressionLidBias = 0.62 * pHead;
        p.forceOpenMouth01 = yawn * 0.85;
        break;
      }
      case "bow_thank": {
        const bow = Math.sin(Math.min(1, clipLocalSec / 1.5) * Math.PI);
        p.chestRotX = 0.52 * bow * pChest;
        p.headRotX = 0.22 * bow * pHead;
        p.shoulderLRotX = -0.15 * bow;
        p.shoulderLRotZ = 0.1;
        p.elbowLRotX = -0.35;
        p.shoulderRRotX = -0.45 * bow;
        p.shoulderRRotY = 0.28 * bow;
        p.elbowRRotX = -1.18 * bow;
        p.expressionLidBias = 0.35 * bow;
        break;
      }
      case "salute_ready": {
        p.hipsRotZ = 0;
        p.chestRotX = -0.04 * pChest;
        p.chestRotY = 0;
        p.headRotX = -0.04 * pHead;
        p.shoulderRRotX = -1.62 * pArm;
        p.shoulderRRotZ = 0.44 * pArm;
        p.elbowRRotX = -1.62 * pForearm;
        p.elbowRRotZ = 0.56 * pForearm;
        p.shoulderLRotX = 0.02;
        p.shoulderLRotZ = -0.14;
        p.elbowLRotX = -0.12;
        p.hipLRotX = 0;
        p.hipLRotZ = -0.03;
        p.kneeLRotX = 0.02;
        p.hipRRotX = 0;
        p.hipRRotZ = 0.03;
        p.kneeRRotX = 0.02;
        p.browLRotZ = Math.PI * 0.5 - 0.14 * pHead;
        p.browRRotZ = Math.PI * 0.5 + 0.14 * pHead;
        break;
      }
      default:
        break;
    }

    // Contrapposto: a standing actor rests on one leg, then shifts to the other every few seconds
    // (the pelvis drops on the free side, the chest counters, the free knee softens).
    if (!isSeated && WEIGHT_SHIFT_CLIPS.has(clipId)) {
      const raw = deterministicWave(t, actorHash, 0.075, 5);
      const w = Math.tanh(raw * 2.4) / Math.tanh(2.4);
      const tilt = -w * 0.035;
      p.hipsPosX += -w * 0.024;
      p.hipsPosY -= Math.abs(w) * 0.007;
      p.hipsRotZ += tilt;
      p.chestRotZ += w * 0.03;
      p.headRotZ += w * 0.012;
      p.hipLRotZ -= tilt;
      p.hipRRotZ -= tilt;
      if (w > 0) {
        p.kneeRRotX += w * 0.13;
        p.hipRRotX -= w * 0.065;
      } else {
        p.kneeLRotX += -w * 0.13;
        p.hipLRotX -= -w * 0.065;
      }
    }

    // Seated Upper-Body Layering: lock pelvis & legs ergonomically to the chair/bench `seat` socket
    // while keeping full upper-body acting across all 50+ compatible dialogue/daily/emotion clips.
    if (isSeated && clipId !== "sit" && clipId !== "sit_relax" && clipId !== "sit_work") {
      applySeatedLegs();
    }

    return p;
  }

  evaluateAt(input: PoseEvalInput): void {
    const t = input.timeSec;
    const sway = deterministicWave(t, this.actorHash, 0.24, 2);
    const isSeated = Boolean(input.isSeated);

    const activePose = this.computeClipJointPose(
      input.activeClip,
      input.clipLocalSec,
      t,
      isSeated,
      input.walkDistanceM,
    );

    const rawBlend = input.blendWeight01 ?? 1;
    const blendW = rawBlend < 0 ? 0 : rawBlend > 1 ? 1 : rawBlend;
    const finalPose =
      input.prevClip && input.prevClip !== input.activeClip && blendW < 0.9999
        ? lerpRigJointPose(
            this.computeClipJointPose(
              input.prevClip,
              input.prevClipLocalSec ?? 0,
              t,
              isSeated,
              input.walkDistanceM,
            ),
            activePose,
            blendW,
          )
        : activePose;

    this.hips.position.set(finalPose.hipsPosX, finalPose.hipsPosY, finalPose.hipsPosZ);
    this.hips.rotation.set(finalPose.hipsRotX, finalPose.hipsRotY, finalPose.hipsRotZ);
    this.chest.rotation.set(finalPose.chestRotX, finalPose.chestRotY, finalPose.chestRotZ);
    this.neck.rotation.set(finalPose.neckRotX, finalPose.neckRotY, finalPose.neckRotZ);
    this.head.rotation.set(finalPose.headRotX, finalPose.headRotY, finalPose.headRotZ);
    this.shoulderL.rotation.set(
      finalPose.shoulderLRotX,
      finalPose.shoulderLRotY,
      finalPose.shoulderLRotZ,
    );
    this.elbowL.rotation.set(finalPose.elbowLRotX, finalPose.elbowLRotY, finalPose.elbowLRotZ);
    this.shoulderR.rotation.set(
      finalPose.shoulderRRotX,
      finalPose.shoulderRRotY,
      finalPose.shoulderRRotZ,
    );
    this.elbowR.rotation.set(finalPose.elbowRRotX, finalPose.elbowRRotY, finalPose.elbowRRotZ);
    this.hipL.rotation.set(finalPose.hipLRotX, finalPose.hipLRotY, finalPose.hipLRotZ);
    this.kneeL.rotation.set(finalPose.kneeLRotX, 0, 0);
    this.hipR.rotation.set(finalPose.hipRRotX, finalPose.hipRRotY, finalPose.hipRRotZ);
    this.kneeR.rotation.set(finalPose.kneeRRotX, 0, 0);
    this.browL.rotation.set(0, 0, finalPose.browLRotZ);
    this.browR.rotation.set(0, 0, finalPose.browRRotZ);

    const expressionLidBias = finalPose.expressionLidBias;
    const forceOpenMouth01 = finalPose.forceOpenMouth01;

    // 3. Head + Iris/Pupil Gaze Tracking (`lookAtWorldPos` with wrapped ±180 deg yaw)
    let pupilOffsetX = sway * 0.0018;
    let pupilOffsetY = 0;
    if (input.lookAtWorldPos) {
      this.root.updateMatrixWorld(true);
      const headWorld = this.getHeadWorldPosition();
      const dx = input.lookAtWorldPos.x - headWorld.x;
      const dy = input.lookAtWorldPos.y - headWorld.y;
      const dz = input.lookAtWorldPos.z - headWorld.z;
      const bodyYaw = this.root.rotation.y + this.hips.rotation.y + this.chest.rotation.y;
      const rawYaw = Math.atan2(dx, dz) - bodyYaw;
      const targetYaw = Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw));
      const distXZ = Math.hypot(dx, dz) || 1;
      const targetPitch = -Math.atan2(dy, distXZ);
      this.head.rotation.y = Math.max(-0.82, Math.min(0.82, targetYaw * 0.62));
      this.head.rotation.x = Math.max(-0.42, Math.min(0.42, targetPitch * 0.58));

      pupilOffsetX = Math.max(-0.0048, Math.min(0.0048, Math.sin(targetYaw * 0.45) * 0.006));
      pupilOffsetY = Math.max(-0.0036, Math.min(0.0036, -Math.sin(targetPitch * 0.45) * 0.005));
    }
    this.pupilPivotL.position.set(pupilOffsetX, pupilOffsetY, 0);
    this.pupilPivotR.position.set(pupilOffsetX, pupilOffsetY, 0);

    // 4. Irregular Deterministic 2-Frame Eyelid Blinks (`evaluateBlink01` — kept mounted to prevent first-blink GPU buffer upload)
    const blink01 = evaluateBlink01(t, this.actorHash);
    const activeLid01 = Math.max(0, Math.min(1, blink01 + expressionLidBias));
    const showLid = activeLid01 > 0.035;
    const baseLidScaleY = this.rigStyle === "stickman" ? 1.18 : 1.14;
    this.eyelidL.visible = true;
    this.eyelidR.visible = true;
    this.eyelidL.scale.y = showLid ? baseLidScaleY : 0.0001;
    this.eyelidR.scale.y = showLid ? baseLidScaleY : 0.0001;
    const lidRotX = -1.12 + activeLid01 * 1.16;
    this.eyelidL.rotation.x = lidRotX;
    this.eyelidR.rotation.x = lidRotX;

    // 5. Secondary Overlapping Follow-Through
    if (this.hairSweepPivot) {
      const hairWave = deterministicWave(t - 0.07, this.actorHash, 0.9, 5);
      this.hairSweepPivot.rotation.z = -this.head.rotation.y * 0.22 + hairWave * 0.06;
      this.hairSweepPivot.rotation.x = -this.head.rotation.x * 0.18;
    }
    if (this.coatSkirtPivot) {
      const skirtFollow = evaluateAction3Phase(input.clipLocalSec, 0.12);
      this.coatSkirtPivot.rotation.z = -this.hips.rotation.y * 0.16 * skirtFollow;
      this.coatSkirtPivot.rotation.x = 0.03 + Math.abs(this.hips.rotation.y) * 0.08;
    }

    // 6. Speaker-Gated Viseme Mouth Shaping & Conversational Gesture Nod (`0.000 rad` when silent!)
    if (input.isSpeakingThisActor && input.speechRms01 > 0.02) {
      const viseme = evaluateVisemeShape(input.speechRms01, t, input.activeWordText);
      const clampedRms = Math.min(1, input.speechRms01);
      this.jaw.rotation.x = viseme.jawRad;
      if (this.stickSmileArc) {
        this.stickSmileArc.visible = false;
        this.mouthMark.visible = true;
        this.mouthMark.scale.set(
          0.62 + viseme.widthScale * 0.62,
          0.34 + viseme.heightScale * 0.44,
          0.36,
        );
      } else {
        this.mouthMark.scale.set(viseme.heightScale, viseme.widthScale, 0.58);
      }
      this.head.rotation.x += Math.sin(t * 9.2) * clampedRms * 0.042;
      this.elbowL.rotation.x -= clampedRms * 0.11;
    } else if (forceOpenMouth01 > 0.04) {
      const open01 = Math.min(1, forceOpenMouth01);
      this.jaw.rotation.x = 0.24 * open01;
      if (this.stickSmileArc) {
        this.stickSmileArc.visible = false;
        this.mouthMark.visible = true;
        this.mouthMark.scale.set(0.75 + 0.35 * open01, 0.42 + 0.62 * open01, 0.38);
      } else {
        this.mouthMark.scale.set(1 + 0.75 * open01, 0.44 + 0.36 * open01, 0.5 + 0.1 * open01);
      }
    } else {
      this.jaw.rotation.x = 0;
      if (this.stickSmileArc) {
        this.stickSmileArc.visible = true;
        this.mouthMark.visible = false;
        this.mouthMark.scale.set(1.0, 0.52, 0.34);
      } else {
        this.mouthMark.scale.set(1, 0.44, 0.5);
      }
    }

    // Hide legacy static 3D stickman face dots when 2.5D ExpressiveFaceOverlay is active
    if (this.faceOverlay) {
      this.pupilPivotL.visible = false;
      this.pupilPivotR.visible = false;
      this.eyelidL.visible = false;
      this.eyelidR.visible = false;
      this.browL.visible = false;
      this.browR.visible = false;
      this.mouthMark.visible = false;
      if (this.stickSmileArc) this.stickSmileArc.visible = false;
      this.faceOverlay.update({
        expression: input.expression ?? inferExpressionFromClip(input.activeClip),
        timeSec: t,
        seed: this.actorHash,
        isSpeaking: input.isSpeakingThisActor,
        speechRms01: input.speechRms01,
        activeWordText: input.activeWordText,
      });
    }

    // Keep contact shadow anchored flat on floor (`worldY = 0.005m`) even during `clay_drop` hops or seated sockets
    const rootY = Math.max(0, this.root.position.y);
    const scaleY = Math.max(0.2, this.root.scale.y);
    const airborneY = input.isSeated ? 0 : rootY;
    const shadowFade = Math.max(0.28, 1 - airborneY * 0.25);
    this.contactShadow.position.y = (0.005 - rootY) / scaleY;
    this.contactShadow.scale.setScalar(shadowFade);
  }

  getHeadWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.head.getWorldPosition(target);
    target.y += this.rigStyle === "stickman" ? 0.15 : 0.12;
    return target;
  }

  getChestWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.chest.getWorldPosition(target);
    target.y += this.rigStyle === "stickman" ? 0.16 : 0.22;
    return target;
  }

  getHandWorldTransform(hand: "left" | "right"): {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  } {
    this.root.updateMatrixWorld(true);
    const socket = hand === "left" ? this.gripSocketL : this.gripSocketR;
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    socket.getWorldPosition(position);
    socket.getWorldQuaternion(quaternion);
    return { position, quaternion };
  }
}
