import { findCatalogCostume } from "@mehan-studio/assets-core";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import {
  evaluateAction3Phase,
  evaluateBlink01,
  evaluateVisemeShape,
} from "../math/AnimationDirectorKinematics.js";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";

export interface BuildRigOptions {
  actorId: string;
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
}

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
      data[o] = 15;
      data[o + 1] = 20;
      data[o + 2] = 32;
      data[o + 3] = Math.round(falloff * 142);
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

export class MehanRig {
  readonly actorId: string;
  readonly seed: number;
  private readonly actorHash: number;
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
    this.seed = options.seed;
    this.actorHash = hashActorId(options.actorId, options.seed);
    const pool = options.pool;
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
    const cheekBlushMat = pool.track(
      options.stylePack.createMaterial(
        "skin",
        { tintHex: isCrashDummy ? 0xe2e8f0 : 0xdf927e },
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
    const irisColorMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        { tintHex: this.actorHash % 2 === 0 ? 0x4b2e1e : 0x1e3a5f },
        options.styleParams,
      ),
    );
    const pupilMat = pool.track(
      options.stylePack.createMaterial("metal", { tintHex: 0x090d16 }, options.styleParams),
    );
    const sparkMat = pool.track(
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const hairMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        { tintHex: this.actorHash % 3 === 0 ? 0x26211f : this.actorHash % 3 === 1 ? 0x4a2511 : 0x3b2a1e },
        options.styleParams,
      ),
    );
    const mouthCavityMat = pool.track(
      options.stylePack.createMaterial("fabric", { tintHex: 0x42141c }, options.styleParams),
    );
    const tongueMat = pool.track(
      options.stylePack.createMaterial("skin", { tintHex: 0xc95b63 }, options.styleParams),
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
    this.contactShadow = new THREE.Mesh(
      pool.track(new THREE.PlaneGeometry(0.68, 0.56)),
      shadowMat,
    );
    this.contactShadow.rotation.x = -Math.PI * 0.5;
    this.contactShadow.position.set(0, 0.005, 0.02);
    this.root.add(this.contactShadow);

    // 1. Hips & Pelvis Capsule + Belt
    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.91, 0);
    this.root.add(this.hips);

    const pelvisMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.118 * buildScaleXZ, 0.05, 8, 16)),
      legsMat,
    );
    pelvisMesh.scale.set(1.14, 0.9, 0.8);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hips.add(pelvisMesh);

    if (!costume.hasCoatSkirt) {
      const beltMesh = new THREE.Mesh(
        pool.track(
          new THREE.CylinderGeometry(0.144 * buildScaleXZ, 0.144 * buildScaleXZ, 0.042, 20),
        ),
        jointMat,
      );
      beltMesh.scale.set(1.08, 1, 0.78);
      beltMesh.position.set(0, 0.055, 0);
      this.hips.add(beltMesh);

      const buckleMesh = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.052, 0.046, 0.025)),
        tieOrAccentMat,
      );
      buckleMesh.position.set(0, 0.055, 0.114 * buildScaleXZ);
      this.hips.add(buckleMesh);
    }

    // 2. Sculpted Tapered Chest, Collar/Hood & Secondary Coat Follow-Through
    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.08, 0);
    this.hips.add(this.chest);

    const torsoGeo = pool.track(new THREE.CapsuleGeometry(0.152 * buildScaleXZ, 0.225, 10, 20));
    const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
    torsoMesh.scale.set(1.15, 1.0, 0.78);
    torsoMesh.position.set(0, 0.22, 0);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chest.add(torsoMesh);

    const isFormalOrLab =
      isLabCoat ||
      options.costumeId === "scholar-suit" ||
      options.costumeId === "director-blazer";

    if (isFormalOrLab) {
      const vestPanel = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.082 * buildScaleXZ, 0.19, 0.016)),
        shirtMat,
      );
      vestPanel.position.set(0, 0.285, 0.114 * buildScaleXZ);
      this.chest.add(vestPanel);

      const tieStrip = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.024, 0.175, 0.02)),
        tieOrAccentMat,
      );
      tieStrip.position.set(0, 0.275, 0.122 * buildScaleXZ);
      this.chest.add(tieStrip);

      const lapelGeo = pool.track(new THREE.BoxGeometry(0.032, 0.19, 0.018));
      for (const side of [-1, 1] as const) {
        const lapel = new THREE.Mesh(lapelGeo, torsoMat);
        lapel.position.set(side * 0.056 * buildScaleXZ, 0.282, 0.121 * buildScaleXZ);
        lapel.rotation.z = side * 0.16;
        this.chest.add(lapel);
      }
    } else if (isHooded) {
      // Clean center storm-placket zipper strip for parka & hoodie (no formal dress-shirt box!)
      const placket = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.022, 0.26, 0.016)),
        jointMat,
      );
      placket.position.set(0, 0.23, 0.118 * buildScaleXZ);
      this.chest.add(placket);
    } else {
      // Clean chest telemetry / mission emblem strip for EVA & crash-test suits
      const chestBadge = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.086 * buildScaleXZ, 0.056, 0.018)),
        tieOrAccentMat,
      );
      chestBadge.position.set(0, 0.29, 0.118 * buildScaleXZ);
      this.chest.add(chestBadge);
    }

    if (isHooded) {
      // Sculpted parka / hoodie collar ring resting cleanly around shoulders
      const hoodRing = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(0.105 * buildScaleXZ, 0.034, 10, 20)),
        torsoMat,
      );
      hoodRing.rotation.x = Math.PI * 0.44;
      hoodRing.position.set(0, 0.415, -0.018);
      hoodRing.castShadow = true;
      this.chest.add(hoodRing);
    }

    if (isEvaSuit) {
      const evaPack = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.22 * buildScaleXZ, 0.26, 0.11)),
        shirtMat,
      );
      evaPack.position.set(0, 0.25, -0.145);
      evaPack.castShadow = true;
      this.chest.add(evaPack);
    }

    if (isLabCoat || isCrashDummy) {
      const pocket = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.052, 0.058, 0.02)),
        isCrashDummy ? tieOrAccentMat : shirtMat,
      );
      pocket.position.set(0.088 * buildScaleXZ, 0.27, 0.119 * buildScaleXZ);
      this.chest.add(pocket);
    }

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
      coatSkirt.receiveShadow = true;
      this.coatSkirtPivot.add(coatSkirt);
    } else {
      this.coatSkirtPivot = null;
    }

    // 3. Neck & Appealing Designer-Vinyl Sculpted Head (Slightly fuller appeal cranium + alive eyes!)
    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.425, 0);
    this.chest.add(this.neck);

    const neckCollar = new THREE.Mesh(
      pool.track(new THREE.TorusGeometry(0.066, 0.015, 8, 18)),
      shirtMat,
    );
    neckCollar.rotation.x = Math.PI * 0.5;
    neckCollar.position.set(0, 0.012, 0);
    this.neck.add(neckCollar);

    const neckMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.048, 0.046, 8, 14)),
      isCrashDummy ? jointMat : skinMat,
    );
    neckMesh.position.set(0, 0.044, 0);
    this.neck.add(neckMesh);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.082, 0);
    this.neck.add(this.head);

    // Sculpted appealing cranium + warm cheek fullness
    const cranium = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.118, 0.048, 16, 26)),
      skinMat,
    );
    cranium.scale.set(1.01, 1.0, 0.97);
    cranium.position.set(0, 0.128, 0);
    cranium.castShadow = true;
    cranium.receiveShadow = true;
    this.head.add(cranium);

    const cheekGeo = pool.track(new THREE.SphereGeometry(0.022, 10, 8));
    for (const side of [-1, 1] as const) {
      const cheek = new THREE.Mesh(cheekGeo, cheekBlushMat);
      cheek.scale.set(1.15, 0.72, 0.42);
      cheek.position.set(side * 0.068, 0.104, 0.098);
      this.head.add(cheek);
    }

    const earGeo = pool.track(new THREE.SphereGeometry(0.026, 10, 10));
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.scale.set(0.55, 1.15, 0.8);
      ear.position.set(side * 0.118, 0.122, -0.005);
      this.head.add(ear);
    }

    const nose = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.014, 0.02, 6, 10)),
      cheekBlushMat,
    );
    nose.position.set(0, 0.116, 0.115);
    nose.rotation.x = -0.2;
    this.head.add(nose);

    // Layered Expressive Eyes: Sclera + Colored Iris + Dark Pupil + Dual Catchlights + Blinking Eyelids!
    const scleraGeo = pool.track(new THREE.SphereGeometry(0.026, 14, 12));
    const irisRingGeo = pool.track(new THREE.SphereGeometry(0.0165, 12, 10));
    const pupilGeo = pool.track(new THREE.SphereGeometry(0.0105, 10, 10));
    const sparkBigGeo = pool.track(new THREE.SphereGeometry(0.0048, 6, 6));
    const sparkSmallGeo = pool.track(new THREE.SphereGeometry(0.0026, 6, 6));
    const eyelidGeo = pool.track(
      new THREE.SphereGeometry(0.0275, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    );
    const browGeo = pool.track(new THREE.CapsuleGeometry(0.0065, 0.032, 6, 10));

    const buildEye = (side: -1 | 1) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.046, 0.134, 0.104);

      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.scale.set(0.96, 1.12, 0.48);
      eyeGroup.add(sclera);

      const pupilPivot = new THREE.Group();
      eyeGroup.add(pupilPivot);

      const iris = new THREE.Mesh(irisRingGeo, irisColorMat);
      iris.scale.set(0.95, 1.08, 0.5);
      iris.position.set(0, -0.001, 0.008);
      pupilPivot.add(iris);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.scale.set(0.95, 1.08, 0.52);
      pupil.position.set(0, -0.001, 0.011);
      pupilPivot.add(pupil);

      const spark1 = new THREE.Mesh(sparkBigGeo, sparkMat);
      spark1.position.set(0.0055, 0.0065, 0.0155);
      const spark2 = new THREE.Mesh(sparkSmallGeo, sparkMat);
      spark2.position.set(-0.0045, -0.005, 0.015);
      pupilPivot.add(spark1, spark2);

      // Upper eyelid cap — rotates down over the eye during 2-frame blinks
      const eyelid = new THREE.Mesh(eyelidGeo, skinMat);
      eyelid.scale.set(0.98, 1.14, 0.56);
      eyelid.rotation.x = -1.18;
      eyeGroup.add(eyelid);

      this.head.add(eyeGroup);

      const brow = new THREE.Mesh(browGeo, hairMat);
      brow.rotation.z = Math.PI * 0.5;
      brow.position.set(side * 0.046, 0.169, 0.11);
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
      const helmetShell = new THREE.Mesh(
        pool.track(
          new THREE.SphereGeometry(0.13, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.64),
        ),
        torsoMat,
      );
      helmetShell.position.set(0, 0.14, -0.006);
      helmetShell.rotation.x = -0.18;
      helmetShell.castShadow = true;
      this.head.add(helmetShell);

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
      // Multi-part sculpted stylized hair crown + secondary spring-lagged forelock sweep!
      const hairCrown = new THREE.Mesh(
        pool.track(
          new THREE.SphereGeometry(0.127, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
        ),
        hairMat,
      );
      hairCrown.scale.set(1.02, 1.06, 1.05);
      hairCrown.position.set(0, 0.146, -0.01);
      hairCrown.rotation.x = -0.24;
      hairCrown.castShadow = true;
      this.head.add(hairCrown);

      const sideLockGeo = pool.track(new THREE.CapsuleGeometry(0.022, 0.055, 6, 10));
      for (const side of [-1, 1] as const) {
        const lock = new THREE.Mesh(sideLockGeo, hairMat);
        lock.position.set(side * 0.112, 0.155, 0.025);
        lock.rotation.z = side * 0.14;
        this.head.add(lock);
      }

      this.hairSweepPivot = new THREE.Group();
      this.hairSweepPivot.position.set(0.0, 0.214, 0.074);
      this.head.add(this.hairSweepPivot);

      const hairSweep = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.036, 0.115, 8, 12)),
        hairMat,
      );
      hairSweep.rotation.z = Math.PI * 0.44;
      hairSweep.rotation.y = 0.22;
      hairSweep.position.set(0.016, 0, 0);
      hairSweep.castShadow = true;
      this.hairSweepPivot.add(hairSweep);
    }

    // Viseme-capable Stylized Mouth + Warm Inner Tongue Accent
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.081, 0.058);
    this.head.add(this.jaw);

    this.mouthMark = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.0085, 0.022, 6, 12)),
      mouthCavityMat,
    );
    this.mouthMark.rotation.z = Math.PI * 0.5;
    this.mouthMark.position.set(0, 0, 0.056);
    this.mouthMark.scale.set(1, 0.44, 0.5);
    this.jaw.add(this.mouthMark);

    const tongue = new THREE.Mesh(
      pool.track(new THREE.SphereGeometry(0.0055, 8, 6)),
      tongueMat,
    );
    tongue.scale.set(1.2, 0.55, 0.6);
    tongue.position.set(0, -0.003, 0.003);
    this.mouthMark.add(tongue);

    // 4. Articulated Ball-Joint Arms, Cuffs & Sculpted Hands
    const jointBallGeo = pool.track(new THREE.SphereGeometry(0.045 * buildScaleXZ, 12, 10));
    const upperArmGeo = pool.track(new THREE.CapsuleGeometry(0.043, 0.18, 8, 14));
    const cuffGeo = pool.track(new THREE.CylinderGeometry(0.045, 0.047, 0.034, 14));
    const foreArmGeo = pool.track(new THREE.CapsuleGeometry(0.037, 0.16, 8, 14));
    const palmGeo = pool.track(new THREE.SphereGeometry(0.041, 12, 10));
    const thumbGeo = pool.track(new THREE.CapsuleGeometry(0.013, 0.024, 6, 8));

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (0.192 * buildScaleXZ), 0.36, 0);
      this.chest.add(shoulder);

      const sJoint = new THREE.Mesh(jointBallGeo, torsoMat);
      shoulder.add(sJoint);

      const upper = new THREE.Mesh(upperArmGeo, torsoMat);
      upper.position.set(0, -0.125, 0);
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.245, 0);
      shoulder.add(elbow);

      const eJoint = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.038, 10, 10)),
        isCrashDummy ? jointMat : torsoMat,
      );
      elbow.add(eJoint);

      const fore = new THREE.Mesh(foreArmGeo, isLabCoat || isHooded ? torsoMat : skinMat);
      fore.position.set(0, -0.115, 0);
      fore.castShadow = true;
      elbow.add(fore);

      const cuff = new THREE.Mesh(cuffGeo, shirtMat);
      cuff.position.set(0, -0.205, 0);
      elbow.add(cuff);

      const hand = new THREE.Mesh(palmGeo, skinMat);
      hand.scale.set(0.86, 1.08, 0.68);
      hand.position.set(0, -0.25, 0.006);
      hand.castShadow = true;
      elbow.add(hand);

      const thumb = new THREE.Mesh(thumbGeo, skinMat);
      thumb.position.set(-side * 0.026, -0.242, 0.026);
      thumb.rotation.z = side * 0.5;
      elbow.add(thumb);

      const gripSocket = new THREE.Group();
      gripSocket.position.set(0, -0.26, 0.044);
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

    // 5. Two-Segment Articulated Legs & Rounded Sneakers/Boots
    const thighGeo = pool.track(new THREE.CapsuleGeometry(0.058 * buildScaleXZ, 0.305, 8, 14));
    const kneeGeo = pool.track(new THREE.SphereGeometry(0.052 * buildScaleXZ, 10, 10));
    const calfGeo = pool.track(new THREE.CapsuleGeometry(0.048 * buildScaleXZ, 0.315, 8, 14));
    const bootUpperGeo = pool.track(new THREE.CapsuleGeometry(0.053, 0.092, 8, 14));
    const bootSoleGeo = pool.track(new THREE.BoxGeometry(0.114, 0.028, 0.218));

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.094 * buildScaleXZ, -0.04, 0);
      this.hips.add(hip);

      const thigh = new THREE.Mesh(thighGeo, legsMat);
      thigh.position.set(0, -0.208, 0);
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.415, 0);
      hip.add(knee);

      const kJoint = new THREE.Mesh(kneeGeo, isCrashDummy ? jointMat : legsMat);
      knee.add(kJoint);

      const calf = new THREE.Mesh(calfGeo, legsMat);
      calf.position.set(0, -0.208, 0);
      calf.castShadow = true;
      knee.add(calf);

      const boot = new THREE.Mesh(bootUpperGeo, jointMat);
      boot.rotation.x = Math.PI * 0.5;
      boot.scale.set(1.03, 1.0, 0.86);
      boot.position.set(0, -0.416, 0.036);
      boot.castShadow = true;
      knee.add(boot);

      const sole = new THREE.Mesh(bootSoleGeo, soleMat);
      sole.position.set(0, -0.442, 0.036);
      sole.receiveShadow = true;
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
    const breathe = deterministicWave(t, this.actorHash, 0.36, 1);
    const sway = deterministicWave(t, this.actorHash, 0.22, 2);
    const swayLag = deterministicWave(t - 0.08, this.actorHash, 0.22, 2);

    // 1. Natural asymmetric contrapposto resting silhouette (hips counter-tilted against shoulders!)
    this.hips.position.set(sway * 0.008, 0.91 + breathe * 0.009, 0);
    this.hips.rotation.set(0, sway * 0.035, -0.022);
    this.chest.rotation.set(breathe * 0.032, 0.065 + swayLag * 0.045, 0.024);
    this.neck.rotation.set(0, 0, 0);
    this.head.rotation.set(-0.028 - breathe * 0.015, -0.045 + swayLag * 0.05, -0.012);
    this.shoulderL.rotation.set(0.09, 0.06, 0.15 + breathe * 0.018);
    this.elbowL.rotation.set(-0.3, 0, 0);
    this.shoulderR.rotation.set(0.05, -0.06, -0.15 - breathe * 0.018);
    this.elbowR.rotation.set(-0.26, 0, 0);
    this.hipL.rotation.set(-0.035, 0, -0.02);
    this.kneeL.rotation.set(0.06, 0, 0);
    this.hipR.rotation.set(0.03, 0, 0.025);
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

    switch (input.activeClip) {
      case "anxious_glance": {
        const glance = Math.sin(Math.max(0, input.clipLocalSec - 0.06) * 3.1) * 0.4;
        this.hips.rotation.y += pHips * 0.08;
        this.chest.rotation.y = 0.065 + glance * 0.34 * pChest;
        this.head.rotation.y = glance * pHead;
        this.shoulderR.rotation.set(-0.54 * pArm, -0.15, -0.12);
        this.elbowR.rotation.set(-0.92 * pForearm, 0, 0);
        this.shoulderL.rotation.set(-0.24 * pArm, 0.12, 0.16);
        this.elbowL.rotation.set(-0.5 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 + 0.22 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 - 0.22 * pHead;
        expressionLidBias = -0.08 * pHead; // Slight wide-eyed alert look
        break;
      }
      case "point_camera": {
        this.hips.rotation.y -= pHips * 0.08;
        this.chest.rotation.y = -0.15 * pChest;
        this.head.rotation.x = -0.05 * pHead;
        this.shoulderR.rotation.set(-1.18 * pArm, -0.16 * pArm, -0.08);
        this.elbowR.rotation.set(-0.26 * pForearm, 0, 0);
        this.shoulderL.rotation.set(0.16 * pArm, 0.08, 0.18);
        this.elbowL.rotation.set(-0.54 * pForearm, 0, 0);
        this.browL.rotation.z = Math.PI * 0.5 - 0.14 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.18 * pHead;
        break;
      }
      case "hold_inspect": {
        this.chest.rotation.x += 0.08 * pChest;
        this.shoulderR.rotation.set(-0.74 * pArm, 0.26 * pArm, -0.08);
        this.elbowR.rotation.set(-0.96 * pForearm, 0, 0);
        this.shoulderL.rotation.set(-0.58 * pArm, -0.22 * pArm, 0.08);
        this.elbowL.rotation.set(-0.84 * pForearm, 0, 0);
        this.head.rotation.x = 0.2 * pHead;
        this.browL.rotation.z = Math.PI * 0.5 - 0.12 * pHead;
        this.browR.rotation.z = Math.PI * 0.5 + 0.12 * pHead;
        expressionLidBias = 0.12 * pHead; // Focused inspection squint
        break;
      }
      case "walk": {
        const stride = Math.sin(t * 5.4);
        const strideLag = Math.sin(t * 5.4 - 0.35);
        this.hipL.rotation.x = stride * 0.48;
        this.kneeL.rotation.x = Math.max(0.05, -stride * 0.54);
        this.hipR.rotation.x = -stride * 0.48;
        this.kneeR.rotation.x = Math.max(0.05, stride * 0.54);
        this.shoulderL.rotation.x = -strideLag * 0.4;
        this.elbowL.rotation.x = -0.34 - Math.max(0, -strideLag) * 0.28;
        this.shoulderR.rotation.x = strideLag * 0.4;
        this.elbowR.rotation.x = -0.34 - Math.max(0, strideLag) * 0.28;
        this.hips.position.y = 0.91 + Math.abs(Math.cos(t * 5.4)) * 0.03;
        this.chest.rotation.y = strideLag * 0.09;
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

    // 3. Head + Iris/Pupil Gaze Tracking (`lookAtWorldPos` or subtle forward engagement)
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

      // Eyes lead head rotation by the remaining 35% angle for crisp lifelike eye contact!
      pupilOffsetX = Math.max(-0.0048, Math.min(0.0048, Math.sin(targetYaw * 0.45) * 0.006));
      pupilOffsetY = Math.max(-0.0036, Math.min(0.0036, -Math.sin(targetPitch * 0.45) * 0.005));
    }
    this.pupilPivotL.position.set(pupilOffsetX, pupilOffsetY, 0);
    this.pupilPivotR.position.set(pupilOffsetX, pupilOffsetY, 0);

    // 4. Irregular Deterministic 2-Frame Eyelid Blinks (`evaluateBlink01`)
    const blink01 = evaluateBlink01(t, this.actorHash);
    const activeLid01 = Math.max(0, Math.min(1, blink01 + expressionLidBias));
    const showLid = activeLid01 > 0.035;
    this.eyelidL.visible = showLid;
    this.eyelidR.visible = showLid;
    const lidRotX = -1.12 + activeLid01 * 1.16;
    this.eyelidL.rotation.x = lidRotX;
    this.eyelidR.rotation.x = lidRotX;

    // 5. Secondary Overlapping Follow-Through on Hair Forelock & Coat Hem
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
    } else {
      this.jaw.rotation.x = 0;
      this.mouthMark.scale.set(1, 0.44, 0.5);
    }

    // Keep contact shadow anchored flat on floor even during hops
    const rootY = Math.max(0, this.root.position.y);
    const shadowFade = Math.max(0.35, 1 - rootY * 0.25);
    this.contactShadow.position.y = Math.max(0.004, 0.005 - rootY);
    this.contactShadow.scale.setScalar(shadowFade);
  }

  getHeadWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.head.getWorldPosition(target);
    target.y += 0.12;
    return target;
  }

  getChestWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.chest.getWorldPosition(target);
    target.y += 0.22;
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
