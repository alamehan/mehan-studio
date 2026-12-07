import { findCatalogCostume } from "@mehan-studio/assets-core";
import type { CastAccessory, CastRigStyle } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import {
  evaluateAction3Phase,
  evaluateBlink01,
  evaluateVisemeShape,
  settleDirector,
} from "../math/AnimationDirectorKinematics.js";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";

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
   * True ONLY when `activeBeat.speaker === "actor:" + actorId`.
   * Prevents background actors from moving their mouths to narrator voiceover.
   */
  isSpeakingThisActor: boolean;
  speechRms01: number;
  activeWordText?: string;
  lookAtWorldPos?: THREE.Vector3;
  isSeated?: boolean;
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

  private readonly kneeL: THREE.Group;
  private readonly kneeR: THREE.Group;
  private readonly browL: THREE.Mesh;
  private readonly browR: THREE.Mesh;
  private readonly eyelidL: THREE.Mesh;
  private readonly eyelidR: THREE.Mesh;
  private readonly pupilPivotL: THREE.Group;
  private readonly pupilPivotR: THREE.Group;
  private readonly mouthMark: THREE.Mesh;
  private readonly hairSweepPivot: THREE.Group | null;
  private readonly coatSkirtPivot: THREE.Group | null;
  private readonly contactShadow: THREE.Mesh;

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

    if (this.rigStyle === "stickman") {
      // =========================================================================
      // PROPER STYLIZED 3D STICKMAN (`~3.7 Head-Heights`, Clean Bean Head, Slender IK Limbs)
      // - No uncanny nose bump, no cheek blush, no boxy boots, no thick chibi tubes!
      // - Crisp porcelain/ivory bean head (`H/W ≈ 0.94`), dark-plum `#241726` ink limbs & lidded eyes
      //   spaced at `0.26 W`, flexible 2-segment spine, and clean role accent collar/accessory.
      // =========================================================================
      this.baseHipsY = 0.88;
      const buildFactor =
        options.bodyBuild === "slim" ? 0.92 : options.bodyBuild === "stocky" ? 1.12 : 1.0;

      const costume = findCatalogCostume(options.costumeId);
      const defaultAccent =
        DEFAULT_STICKMAN_ACCENTS[this.actorHash % DEFAULT_STICKMAN_ACCENTS.length]!;
      const accentHex = parseHexAccent(
        options.accentColor,
        costume ? costume.torsoTintHex : defaultAccent,
      );

      const headMat = pool.track(
        options.stylePack.createMaterial("paper", { tintHex: 0xfbf8f3 }, options.styleParams),
      );
      const limbInkMat = pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: 0x221b29 }, options.styleParams),
      );
      const accentMat = pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: accentHex }, options.styleParams),
      );
      const featureInkMat = pool.track(
        options.stylePack.createMaterial("metal", { tintHex: 0x1e1424 }, options.styleParams),
      );
      const glassLensMat = pool.track(
        options.stylePack.createMaterial(
          "glass",
          { tintHex: 0xdbeafe, opacity: 0.36 },
          options.styleParams,
        ),
      );

      // 1. Pelvis / Hips Pivot (`y = 0.88m`, seated drops cleanly to `0.46m` chair height!)
      this.hips = new THREE.Group();
      this.hips.position.set(0, this.baseHipsY, 0);
      this.root.add(this.hips);

      const pelvisHub = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.044 * buildFactor, 14, 12)),
        limbInkMat,
      );
      pelvisHub.scale.set(1.12, 0.95, 0.92);
      pelvisHub.castShadow = true;
      this.hips.add(pelvisHub);

      const lowerSpine = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.036 * buildFactor, 0.14, 8, 16)),
        limbInkMat,
      );
      lowerSpine.position.set(0, 0.085, 0);
      lowerSpine.castShadow = true;
      this.hips.add(lowerSpine);

      // 2. Flexible Upper Spine / Chest (`0.16m -> 0.44m` above hips) + Role Accent Band/Scarf
      this.chest = new THREE.Group();
      this.chest.position.set(0, 0.15, 0);
      this.hips.add(this.chest);

      const upperTorsoBean = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.056 * buildFactor, 0.21, 10, 18)),
        accentMat,
      );
      upperTorsoBean.scale.set(1.06, 1.0, 0.86);
      upperTorsoBean.position.set(0, 0.145, 0);
      upperTorsoBean.castShadow = true;
      upperTorsoBean.receiveShadow = true;
      this.chest.add(upperTorsoBean);

      const shoulderBar = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.025, 0.19 * buildFactor, 8, 14)),
        limbInkMat,
      );
      shoulderBar.rotation.z = Math.PI * 0.5;
      shoulderBar.position.set(0, 0.245, 0);
      shoulderBar.castShadow = true;
      this.chest.add(shoulderBar);

      // Optional Tie accessory
      const accessory = options.accessory ?? "none";
      if (accessory === "tie") {
        const tieMesh = new THREE.Mesh(
          pool.track(new THREE.BoxGeometry(0.028, 0.16, 0.016)),
          featureInkMat,
        );
        tieMesh.position.set(0, 0.16, 0.052 * buildFactor);
        this.chest.add(tieMesh);
      }

      this.coatSkirtPivot = null;
      this.hairSweepPivot = null;

      // 3. Neck & Clean Bean-Capsule Head (`W ≈ 0.34m`, `HH ≈ 0.32m`, `H/W = 0.94`, zero nose/ears/blush!)
      this.neck = new THREE.Group();
      this.neck.position.set(0, 0.285, 0);
      this.chest.add(this.neck);

      const neckStem = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.024, 0.028, 0.05, 12)),
        limbInkMat,
      );
      neckStem.position.set(0, 0.02, 0);
      this.neck.add(neckStem);

      this.head = new THREE.Group();
      this.head.position.set(0, 0.04, 0);
      this.neck.add(this.head);

      const beanHead = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.164, 26, 22)),
        headMat,
      );
      // H/W = 0.94 slightly wider than tall (`characters.md` §1.1 measured ratio)
      beanHead.scale.set(1.03, 0.97, 0.96);
      beanHead.position.set(0, 0.152, 0);
      beanHead.castShadow = true;
      beanHead.receiveShadow = true;
      this.head.add(beanHead);

      // Expressive Lidded Stickman Eyes (`0.26 W` spacing = `±0.044m` from center, crisp dark plum, zero toy catchlights)
      const eyeOvalGeo = pool.track(new THREE.SphereGeometry(0.019, 14, 12));
      const lidBarGeo = pool.track(new THREE.CapsuleGeometry(0.0055, 0.028, 6, 10));
      const eyelidCapGeo = pool.track(
        new THREE.SphereGeometry(0.0215, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      );
      const browGeo = pool.track(new THREE.CapsuleGeometry(0.0065, 0.036, 6, 10));

      const buildStickEye = (side: -1 | 1) => {
        const eyeGroup = new THREE.Group();
        eyeGroup.position.set(side * 0.044, 0.156, 0.15);

        const pupilPivot = new THREE.Group();
        eyeGroup.add(pupilPivot);

        const eyeDot = new THREE.Mesh(eyeOvalGeo, featureInkMat);
        eyeDot.scale.set(0.84, 1.12, 0.45);
        pupilPivot.add(eyeDot);

        const lidLine = new THREE.Mesh(lidBarGeo, featureInkMat);
        lidLine.rotation.z = Math.PI * 0.5;
        lidLine.position.set(0, 0.015, 0.004);
        pupilPivot.add(lidLine);

        const eyelid = new THREE.Mesh(eyelidCapGeo, headMat);
        eyelid.scale.set(0.95, 1.18, 0.55);
        eyelid.rotation.x = -1.18;
        eyeGroup.add(eyelid);

        this.head.add(eyeGroup);

        const brow = new THREE.Mesh(browGeo, featureInkMat);
        brow.rotation.z = Math.PI * 0.5;
        brow.position.set(side * 0.046, 0.2, 0.148);
        this.head.add(brow);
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

      // Optional clean silhouette accessories (`glasses`, `cap`, `headband`, `hardhat`)
      if (accessory === "glasses") {
        const rimGeo = pool.track(new THREE.TorusGeometry(0.034, 0.0045, 8, 20));
        const lensGeo = pool.track(new THREE.CircleGeometry(0.032, 18));
        for (const side of [-1, 1] as const) {
          const rim = new THREE.Mesh(rimGeo, featureInkMat);
          rim.position.set(side * 0.046, 0.156, 0.158);
          const lens = new THREE.Mesh(lensGeo, glassLensMat);
          lens.position.set(side * 0.046, 0.156, 0.157);
          this.head.add(rim, lens);
        }
        const bridge = new THREE.Mesh(
          pool.track(new THREE.CapsuleGeometry(0.0038, 0.02, 4, 8)),
          featureInkMat,
        );
        bridge.rotation.z = Math.PI * 0.5;
        bridge.position.set(0, 0.16, 0.158);
        this.head.add(bridge);
      } else if (accessory === "cap" || accessory === "hardhat") {
        const dome = new THREE.Mesh(
          pool.track(
            new THREE.SphereGeometry(0.168, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
          ),
          accentMat,
        );
        dome.position.set(0, 0.168, 0);
        dome.castShadow = true;
        const brim = new THREE.Mesh(
          pool.track(new THREE.CylinderGeometry(0.15, 0.16, 0.018, 20, 1, false, -0.9, 1.8)),
          accentMat,
        );
        brim.position.set(0, 0.205, 0.06);
        brim.rotation.x = 0.12;
        this.head.add(dome, brim);
      } else if (accessory === "headband") {
        const band = new THREE.Mesh(
          pool.track(new THREE.TorusGeometry(0.161, 0.016, 8, 24)),
          accentMat,
        );
        band.rotation.x = Math.PI * 0.5 - 0.12;
        band.position.set(0, 0.215, 0);
        this.head.add(band);
      }

      // Viseme Mouth (`jaw` + `mouthMark`)
      this.jaw = new THREE.Group();
      this.jaw.position.set(0, 0.102, 0.092);
      this.head.add(this.jaw);

      this.mouthMark = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.0075, 0.024, 6, 12)),
        featureInkMat,
      );
      this.mouthMark.rotation.z = Math.PI * 0.5;
      this.mouthMark.position.set(0, 0, 0.064);
      this.mouthMark.scale.set(1, 0.44, 0.5);
      this.jaw.add(this.mouthMark);

      // 4. Slender Tapered Stickman Arms (`radius ≈ 0.024m`) + Smooth Joint Spheres + Ink-Dot Hands
      const jointSphereGeo = pool.track(new THREE.SphereGeometry(0.028, 12, 10));
      const upperArmGeo = pool.track(new THREE.CapsuleGeometry(0.024, 0.2, 8, 14));
      const foreArmGeo = pool.track(new THREE.CapsuleGeometry(0.022, 0.19, 8, 14));
      const handDotGeo = pool.track(new THREE.SphereGeometry(0.033, 12, 10));

      const buildStickArm = (side: -1 | 1) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * (0.118 * buildFactor), 0.245, 0);
        this.chest.add(shoulder);

        const sJoint = new THREE.Mesh(jointSphereGeo, limbInkMat);
        shoulder.add(sJoint);

        const upper = new THREE.Mesh(upperArmGeo, limbInkMat);
        upper.position.set(0, -0.12, 0);
        upper.castShadow = true;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.set(0, -0.24, 0);
        shoulder.add(elbow);

        const eJoint = new THREE.Mesh(jointSphereGeo, limbInkMat);
        elbow.add(eJoint);

        const fore = new THREE.Mesh(foreArmGeo, limbInkMat);
        fore.position.set(0, -0.115, 0);
        fore.castShadow = true;
        elbow.add(fore);

        const hand = new THREE.Mesh(handDotGeo, limbInkMat);
        hand.scale.set(0.94, 1.05, 0.85);
        hand.position.set(0, -0.235, 0.006);
        hand.castShadow = true;
        elbow.add(hand);

        const gripSocket = new THREE.Group();
        gripSocket.position.set(0, -0.245, 0.04);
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

      // 5. Slender Stickman Legs (`thigh 0.42m + shin 0.42m`) + Outward-Angled Capsule Feet
      const thighGeo = pool.track(new THREE.CapsuleGeometry(0.027, 0.36, 8, 14));
      const calfGeo = pool.track(new THREE.CapsuleGeometry(0.025, 0.36, 8, 14));
      const footCapsuleGeo = pool.track(new THREE.CapsuleGeometry(0.028, 0.088, 8, 14));

      const buildStickLeg = (side: -1 | 1) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.064 * buildFactor, -0.02, 0);
        this.hips.add(hip);

        const thigh = new THREE.Mesh(thighGeo, limbInkMat);
        thigh.position.set(0, -0.21, 0);
        thigh.castShadow = true;
        hip.add(thigh);

        const knee = new THREE.Group();
        knee.position.set(0, -0.42, 0);
        hip.add(knee);

        const kJoint = new THREE.Mesh(jointSphereGeo, limbInkMat);
        knee.add(kJoint);

        const calf = new THREE.Mesh(calfGeo, limbInkMat);
        calf.position.set(0, -0.21, 0);
        calf.castShadow = true;
        knee.add(calf);

        const foot = new THREE.Mesh(footCapsuleGeo, limbInkMat);
        foot.rotation.x = Math.PI * 0.5;
        foot.rotation.z = -side * 0.14; // Subtle natural outward A-stance
        foot.position.set(side * 0.01, -0.415, 0.036);
        foot.castShadow = true;
        foot.receiveShadow = true;
        knee.add(foot);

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

  evaluateAt(input: PoseEvalInput): void {
    const t = input.timeSec;
    const breathe = deterministicWave(t, this.actorHash, 0.38, 1);
    const sway = deterministicWave(t, this.actorHash, 0.24, 2);
    const swayLag = deterministicWave(t - 0.08, this.actorHash, 0.24, 2);

    // 1. Natural asymmetric contrapposto resting silhouette (`characters.md` §1.5: 3–6 deg lean, asymmetric arms!)
    this.hips.position.set(sway * 0.008, this.baseHipsY + breathe * 0.009, 0);
    this.hips.rotation.set(0, sway * 0.035, -0.025);
    this.chest.rotation.set(0.045 + breathe * 0.03, 0.06 + swayLag * 0.045, 0.03);
    this.neck.rotation.set(0, 0, 0);
    this.head.rotation.set(-0.032 - breathe * 0.015, -0.04 + swayLag * 0.05, -0.018);
    this.shoulderL.rotation.set(0.08, 0.06, 0.14 + breathe * 0.018);
    this.elbowL.rotation.set(-0.28, 0, 0);
    this.shoulderR.rotation.set(0.04, -0.06, -0.14 - breathe * 0.018);
    this.elbowR.rotation.set(-0.24, 0, 0);
    this.hipL.rotation.set(-0.035, 0, -0.03);
    this.kneeL.rotation.set(0.055, 0, 0);
    this.hipR.rotation.set(0.03, 0, 0.03);
    this.kneeR.rotation.set(0.03, 0, 0);
    this.browL.rotation.set(0, 0, Math.PI * 0.5 + 0.04);
    this.browR.rotation.set(0, 0, Math.PI * 0.5 - 0.04);

    // 2. Hierarchical `2–4f` Overlapping 3-Phase Action Kinematics (`Anticipation -> Arc -> Settle`)
    const pHips = evaluateAction3Phase(input.clipLocalSec, 0.0);
    const pChest = evaluateAction3Phase(input.clipLocalSec, 0.035);
    const pHead = evaluateAction3Phase(input.clipLocalSec, 0.065);
    const pArm = evaluateAction3Phase(input.clipLocalSec, 0.075);
    const pForearm = evaluateAction3Phase(input.clipLocalSec, 0.105);

    let expressionLidBias = 0;
    let forceShockMouth = false;

    switch (input.activeClip) {
      case "walk": {
        // 1.1 Hz brisk expressive stride (`characters.md`: 5% bob, 4–6 deg forward lean, opposing arm swing)
        const freq = 6.2;
        const stride = Math.sin(t * freq);
        const strideLag = Math.sin(t * freq - 0.32);
        this.hipL.rotation.x = stride * 0.56;
        this.kneeL.rotation.x = Math.max(0.06, -stride * 0.64);
        this.hipR.rotation.x = -stride * 0.56;
        this.kneeR.rotation.x = Math.max(0.06, stride * 0.64);
        this.shoulderL.rotation.x = -strideLag * 0.48;
        this.elbowL.rotation.x = -0.36 - Math.max(0, -strideLag) * 0.34;
        this.shoulderR.rotation.x = strideLag * 0.48;
        this.elbowR.rotation.x = -0.36 - Math.max(0, strideLag) * 0.34;
        this.hips.position.y = this.baseHipsY + Math.abs(Math.cos(t * freq)) * 0.036;
        this.chest.rotation.x = 0.085;
        this.chest.rotation.y = strideLag * 0.11;
        this.head.rotation.x = -0.05;
        break;
      }
      case "sit":
      case "sit_work": {
        // Seated ergonomically (`worldHipsY ≈ 0.49m`, compensates automatically for `seat` socket `root.position.y`)
        const targetWorldHipsY = 0.49 + breathe * 0.005;
        this.hips.position.y = Math.max(0.03, targetWorldHipsY - Math.max(0, this.root.position.y));
        this.hips.rotation.set(0, 0, 0);
        this.hipL.rotation.set(-1.52, 0, -0.06);
        this.kneeL.rotation.set(1.5, 0, 0);
        this.hipR.rotation.set(-1.52, 0, 0.06);
        this.kneeR.rotation.set(1.5, 0, 0);
        if (input.activeClip === "sit_work") {
          const typeOscL = Math.sin(t * 11.5) * 0.07;
          const typeOscR = Math.cos(t * 12.8) * 0.07;
          this.chest.rotation.set(0.14, sway * 0.02, 0);
          this.head.rotation.set(0.18, sway * 0.04, 0);
          this.shoulderL.rotation.set(-0.78, 0.16, 0.08);
          this.elbowL.rotation.set(-0.82 + typeOscL, 0, 0);
          this.shoulderR.rotation.set(-0.78, -0.16, -0.08);
          this.elbowR.rotation.set(-0.82 + typeOscR, 0, 0);
        } else {
          this.chest.rotation.set(-0.04, sway * 0.03, 0);
          this.shoulderL.rotation.set(-0.32, 0.08, 0.12);
          this.elbowL.rotation.set(-0.85, 0, 0);
          this.shoulderR.rotation.set(-0.32, -0.08, -0.12);
          this.elbowR.rotation.set(-0.85, 0, 0);
        }
        break;
      }
      case "point_camera":
      case "point_prop": {
        this.hips.rotation.y -= pHips * 0.09;
        this.chest.rotation.y = -0.16 * pChest;
        this.chest.rotation.x += 0.06 * pChest;
        this.head.rotation.x = -0.05 * pHead;
        this.shoulderR.rotation.set(-1.24 * pArm, -0.16 * pArm, -0.08);
        this.elbowR.rotation.set(-0.22 * pForearm, 0, 0);
        this.shoulderL.rotation.set(0.18 * pArm, 0.08, 0.2);
        this.elbowL.rotation.set(-0.52 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 - 0.14 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.2 * pHead;
        break;
      }
      case "explain": {
        const beatHand = Math.sin(t * 5.2) * 0.12;
        this.chest.rotation.x += 0.07 * pChest;
        this.shoulderR.rotation.set((-0.72 + beatHand) * pArm, -0.22 * pArm, -0.16);
        this.elbowR.rotation.set(-0.88 * pForearm, 0, 0);
        this.shoulderL.rotation.set((-0.58 - beatHand) * pArm, 0.2 * pArm, 0.16);
        this.elbowL.rotation.set(-0.82 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 - 0.1 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.12 * pHead;
        break;
      }
      case "hold_inspect":
      case "carry": {
        this.chest.rotation.x += 0.09 * pChest;
        this.shoulderR.rotation.set(-0.76 * pArm, 0.24 * pArm, -0.08);
        this.elbowR.rotation.set(-0.96 * pForearm, 0, 0);
        this.shoulderL.rotation.set(-0.62 * pArm, -0.22 * pArm, 0.08);
        this.elbowL.rotation.set(-0.88 * pForearm, 0, 0);
        this.head.rotation.x = (input.activeClip === "carry" ? 0.04 : 0.2) * pHead;
        this.browL.rotation.z = Math.PI * 0.5 - 0.12 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.12 * pHead;
        expressionLidBias = 0.1 * pHead;
        break;
      }
      case "anxious_glance": {
        const glance = Math.sin(Math.max(0, input.clipLocalSec - 0.06) * 3.1) * 0.42;
        this.hips.rotation.y += pHips * 0.08;
        this.chest.rotation.y = 0.065 + glance * 0.34 * pChest;
        this.head.rotation.y = glance * pHead;
        this.shoulderR.rotation.set(-0.54 * pArm, -0.15, -0.12);
        this.elbowR.rotation.set(-0.92 * pForearm, 0, 0);
        this.shoulderL.rotation.set(-0.24 * pArm, 0.12, 0.16);
        this.elbowL.rotation.set(-0.5 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 + 0.22 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 - 0.22 * pHead;
        expressionLidBias = -0.08 * pHead;
        break;
      }
      case "react_shock": {
        const recoil = settleDirector(input.clipLocalSec, 4.5, 5.0);
        this.hips.position.y += Math.max(0, recoil) * 0.055;
        this.chest.rotation.x = -0.18 * pChest - recoil * 0.08;
        this.head.rotation.x = -0.14 * pHead;
        this.shoulderL.rotation.set(-1.35 * pArm, 0.2, 0.42 * pArm);
        this.elbowL.rotation.set(-0.95 * pForearm, 0, 0);
        this.shoulderR.rotation.set(-1.35 * pArm, -0.2, -0.42 * pArm);
        this.elbowR.rotation.set(-0.95 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 + 0.26 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 - 0.26 * pHead;
        expressionLidBias = -0.35;
        forceShockMouth = input.clipLocalSec < 0.9;
        break;
      }
      case "think": {
        this.hips.rotation.z = -0.05 * pHips;
        this.chest.rotation.z = 0.06 * pChest;
        this.head.rotation.set(0.08 * pHead, 0.12 * pHead, 0.09 * pHead);
        // Right hand under chin, left hand resting on hip
        this.shoulderR.rotation.set(-0.98 * pArm, 0.25 * pArm, -0.08);
        this.elbowR.rotation.set(-1.55 * pForearm, 0, 0);
        this.shoulderL.rotation.set(0.15 * pArm, 0.1, 0.42 * pArm);
        this.elbowL.rotation.set(-1.1 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 - 0.08 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.24 * pHead; // Skeptical asymmetrical brow!
        break;
      }
      case "nod": {
        const nodOsc = Math.sin(Math.min(1.2, input.clipLocalSec) * Math.PI * 3.3);
        this.head.rotation.x = nodOsc * 0.22;
        this.chest.rotation.x += nodOsc * 0.05;
        this.shoulderR.rotation.set(-0.42 * pArm, -0.1, -0.14);
        this.elbowR.rotation.set(-0.72 * pForearm, 0, 0);
        break;
      }
      case "wave":
      case "celebrate": {
        const waveOsc = Math.sin(t * 8.5) * 0.28;
        this.hips.position.y +=
          input.activeClip === "celebrate" ? Math.abs(Math.sin(t * 6.5)) * 0.048 : 0;
        this.shoulderR.rotation.set(-2.55 * pArm, 0, -0.25 + waveOsc);
        this.elbowR.rotation.set(-0.35 + waveOsc * 0.4, 0, 0);
        if (input.activeClip === "celebrate") {
          this.shoulderL.rotation.set(-2.5 * pArm, 0, 0.25 - waveOsc);
          this.elbowL.rotation.set(-0.35 - waveOsc * 0.4, 0, 0);
          this.chest.rotation.x = -0.08 * pChest;
        }
        this.browL.rotation.z = Math.PI * 0.5 - 0.18 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      case "dramatic_turn": {
        this.hips.rotation.y = pHips * 0.48;
        this.chest.rotation.y = pChest * 0.24;
        this.head.rotation.y = pHead * 0.3;
        this.shoulderR.rotation.set(-0.38 * pArm, -0.1, -0.18);
        this.elbowR.rotation.set(-0.64 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 - 0.18 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      default:
        break;
    }

    // Preserve natural seated legs whenever actor is mounted on a chair/bench `seat` socket while performing upper-body acting clips
    if (
      input.isSeated &&
      input.activeClip !== "sit" &&
      input.activeClip !== "sit_work" &&
      input.activeClip !== "walk"
    ) {
      const targetWorldHipsY = 0.49 + breathe * 0.005;
      this.hips.position.y = Math.max(0.03, targetWorldHipsY - Math.max(0, this.root.position.y));
      this.hips.rotation.x = 0;
      this.hips.rotation.z = 0;
      this.hipL.rotation.set(-1.52, 0, -0.06);
      this.kneeL.rotation.set(1.5, 0, 0);
      this.hipR.rotation.set(-1.52, 0, 0.06);
      this.kneeR.rotation.set(1.5, 0, 0);
    }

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
      this.mouthMark.scale.set(viseme.heightScale, viseme.widthScale, 0.58);
      this.head.rotation.x += Math.sin(t * 9.2) * clampedRms * 0.042;
      this.elbowL.rotation.x -= clampedRms * 0.11;
    } else if (forceShockMouth) {
      this.jaw.rotation.x = 0.24;
      this.mouthMark.scale.set(1.75, 0.8, 0.6);
    } else {
      this.jaw.rotation.x = 0;
      this.mouthMark.scale.set(1, 0.44, 0.5);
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
