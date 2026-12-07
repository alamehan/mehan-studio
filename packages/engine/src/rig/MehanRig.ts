import { findCatalogCostume } from "@mehan-studio/assets-core";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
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
   * Prevents background actors from flapping their jaws to narrator voiceover.
   */
  isSpeakingThisActor: boolean;
  speechRms01: number;
  lookAtWorldPos?: THREE.Vector3;
}

export class MehanRig {
  readonly actorId: string;
  readonly seed: number;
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
  private readonly mouthMark: THREE.Mesh;

  constructor(options: BuildRigOptions) {
    this.actorId = options.actorId;
    this.seed = options.seed;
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
      options.bodyBuild === "slim" ? 0.9 : options.bodyBuild === "stocky" ? 1.15 : 1.0;

    const isCrashDummy = options.costumeId === "crash-test-suit";
    const isLabCoat = options.costumeId === "lab-coat-1940";

    const skinMat = pool.track(
      options.stylePack.createMaterial(
        isCrashDummy ? "paper" : "skin",
        isCrashDummy ? { tintHex: 0xf1f5f9 } : { tintHex: 0xe8b496 },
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
        { tintHex: isCrashDummy ? 0xff4d00 : isLabCoat ? 0xb45309 : 0xdc2626 },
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
      options.stylePack.createMaterial(
        "metal",
        { tintHex: 0x1e293b },
        options.styleParams,
      ),
    );
    const scleraMat = pool.track(
      options.stylePack.createMaterial(
        "paper",
        { tintHex: 0xffffff },
        options.styleParams,
      ),
    );
    const irisMat = pool.track(
      options.stylePack.createMaterial(
        "metal",
        { tintHex: 0x0f172a },
        options.styleParams,
      ),
    );
    const hairMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        { tintHex: options.seed % 2 === 0 ? 0x292524 : 0x451a03 },
        options.styleParams,
      ),
    );
    const mouthCavityMat = pool.track(
      options.stylePack.createMaterial(
        "fabric",
        { tintHex: 0x3b1219 },
        options.styleParams,
      ),
    );
    const visorMat = pool.track(
      options.stylePack.createMaterial(
        "glass",
        { tintHex: 0x38bdf8, opacity: 0.78 },
        options.styleParams,
      ),
    );
    const soleMat = pool.track(
      options.stylePack.createMaterial(
        "paper",
        { tintHex: 0xe2e8f0 },
        options.styleParams,
      ),
    );

    this.root = new THREE.Group();
    this.root.name = `actor-${options.actorId}`;

    // 1. Hips & Pelvis Capsule + Belt
    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.92, 0);
    this.root.add(this.hips);

    const pelvisMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.118 * buildScaleXZ, 0.05, 8, 16)),
      legsMat,
    );
    pelvisMesh.scale.set(1.12, 0.9, 0.78);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hips.add(pelvisMesh);

    if (!costume.hasCoatSkirt) {
      const beltMesh = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.142 * buildScaleXZ, 0.142 * buildScaleXZ, 0.042, 20)),
        jointMat,
      );
      beltMesh.scale.set(1.08, 1, 0.77);
      beltMesh.position.set(0, 0.055, 0);
      this.hips.add(beltMesh);

      const buckleMesh = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.052, 0.046, 0.025)),
        tieOrAccentMat,
      );
      buckleMesh.position.set(0, 0.055, 0.112 * buildScaleXZ);
      this.hips.add(buckleMesh);
    }

    // 2. Sculpted Tapered Chest, Lapels & Costume Layering
    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.08, 0);
    this.hips.add(this.chest);

    const torsoGeo = pool.track(new THREE.CapsuleGeometry(0.148 * buildScaleXZ, 0.23, 10, 20));
    const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
    torsoMesh.scale.set(1.14, 1.0, 0.76);
    torsoMesh.position.set(0, 0.22, 0);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chest.add(torsoMesh);

    // Inner V-Shirt / Vest front panel + Tie / Telemetry Stripe (flush tailored fit!)
    const vestPanel = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.092 * buildScaleXZ, 0.22, 0.012)),
      shirtMat,
    );
    vestPanel.position.set(0, 0.27, 0.111 * buildScaleXZ);
    this.chest.add(vestPanel);

    const tieStrip = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.028, 0.19, 0.014)),
      tieOrAccentMat,
    );
    tieStrip.position.set(0, 0.26, 0.114 * buildScaleXZ);
    this.chest.add(tieStrip);

    // Sleek Flush Tailored Lapels
    const lapelGeo = pool.track(new THREE.BoxGeometry(0.032, 0.2, 0.01));
    for (const side of [-1, 1] as const) {
      const lapel = new THREE.Mesh(lapelGeo, torsoMat);
      lapel.position.set(side * 0.056 * buildScaleXZ, 0.275, 0.115 * buildScaleXZ);
      lapel.rotation.z = side * 0.16;
      this.chest.add(lapel);
    }

    // Breast pocket accent on lab coat / jacket
    if (isLabCoat || isCrashDummy) {
      const pocket = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.052, 0.058, 0.02)),
        isCrashDummy ? tieOrAccentMat : shirtMat,
      );
      pocket.position.set(0.088 * buildScaleXZ, 0.27, 0.115 * buildScaleXZ);
      this.chest.add(pocket);
    }

    if (costume.hasCoatSkirt) {
      const coatSkirt = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.156 * buildScaleXZ, 0.198 * buildScaleXZ, 0.27, 20)),
        torsoMat,
      );
      coatSkirt.scale.set(1.14, 1, 0.84);
      coatSkirt.position.set(0, -0.05, 0);
      coatSkirt.castShadow = true;
      coatSkirt.receiveShadow = true;
      this.chest.add(coatSkirt);
    }

    // 3. Neck Ball-Joint & Sculpted Stylized Head
    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.43, 0);
    this.chest.add(this.neck);

    const neckCollar = new THREE.Mesh(
      pool.track(new THREE.TorusGeometry(0.064, 0.014, 8, 18)),
      shirtMat,
    );
    neckCollar.rotation.x = Math.PI * 0.5;
    neckCollar.position.set(0, 0.012, 0);
    this.neck.add(neckCollar);

    const neckMesh = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.048, 0.05, 8, 14)),
      isCrashDummy ? jointMat : skinMat,
    );
    neckMesh.position.set(0, 0.046, 0);
    this.neck.add(neckMesh);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.085, 0);
    this.neck.add(this.head);

    // Smooth sculpted cranium capsule
    const cranium = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.112, 0.048, 14, 24)),
      skinMat,
    );
    cranium.scale.set(0.97, 1.0, 0.96);
    cranium.position.set(0, 0.125, 0);
    cranium.castShadow = true;
    cranium.receiveShadow = true;
    this.head.add(cranium);

    // Ears
    const earGeo = pool.track(new THREE.SphereGeometry(0.025, 10, 10));
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.scale.set(0.55, 1.15, 0.8);
      ear.position.set(side * 0.11, 0.12, -0.005);
      this.head.add(ear);
    }

    // Sculpted nose bridge
    const nose = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.013, 0.022, 6, 10)),
      skinMat,
    );
    nose.position.set(0, 0.116, 0.108);
    nose.rotation.x = -0.18;
    this.head.add(nose);

    // Layered Expressive Eyes (Sclera + Iris + Catchlight) & Dynamic Brows
    const scleraGeo = pool.track(new THREE.SphereGeometry(0.024, 12, 10));
    const irisGeo = pool.track(new THREE.SphereGeometry(0.014, 10, 10));
    const sparkGeo = pool.track(new THREE.SphereGeometry(0.005, 6, 6));
    const browGeo = pool.track(new THREE.BoxGeometry(0.042, 0.01, 0.014));

    const buildEye = (side: -1 | 1) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.044, 0.132, 0.098);

      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      sclera.scale.set(0.95, 1.12, 0.45);
      eyeGroup.add(sclera);

      const iris = new THREE.Mesh(irisGeo, irisMat);
      iris.scale.set(0.95, 1.08, 0.5);
      iris.position.set(0, -0.001, 0.008);
      eyeGroup.add(iris);

      const spark = new THREE.Mesh(sparkGeo, scleraMat);
      spark.position.set(side * 0.004 + 0.003, 0.006, 0.014);
      eyeGroup.add(spark);

      this.head.add(eyeGroup);

      const brow = new THREE.Mesh(browGeo, hairMat);
      brow.position.set(side * 0.045, 0.164, 0.103);
      this.head.add(brow);
      return brow;
    };

    this.browL = buildEye(-1);
    this.browR = buildEye(1);

    if (costume.hasHelmetVisor) {
      const helmetShell = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.124, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62)),
        torsoMat,
      );
      helmetShell.position.set(0, 0.138, -0.006);
      helmetShell.rotation.x = -0.18;
      helmetShell.castShadow = true;
      this.head.add(helmetShell);

      const visor = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.122, 0.122, 0.062, 20, 1, false, -Math.PI * 0.36, Math.PI * 0.72)),
        visorMat,
      );
      visor.position.set(0, 0.132, 0.006);
      this.head.add(visor);
    } else {
      // Sculpted multi-part stylized hair volume
      const hairCrown = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.121, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
        hairMat,
      );
      hairCrown.scale.set(1.01, 1.06, 1.04);
      hairCrown.position.set(0, 0.144, -0.008);
      hairCrown.rotation.x = -0.24;
      hairCrown.castShadow = true;
      this.head.add(hairCrown);

      const hairSweep = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.036, 0.11, 8, 12)),
        hairMat,
      );
      hairSweep.rotation.z = Math.PI * 0.44;
      hairSweep.rotation.y = 0.22;
      hairSweep.position.set(0.015, 0.212, 0.072);
      hairSweep.castShadow = true;
      this.head.add(hairSweep);
    }

    // Clean Stylized Mouth & Articulated Jaw (subtle resting expression, opens smoothly on speech!)
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.082, 0.055);
    this.head.add(this.jaw);

    this.mouthMark = new THREE.Mesh(
      pool.track(new THREE.CapsuleGeometry(0.008, 0.022, 6, 10)),
      mouthCavityMat,
    );
    this.mouthMark.rotation.z = Math.PI * 0.5;
    this.mouthMark.position.set(0, 0, 0.052);
    this.mouthMark.scale.set(1, 0.45, 0.5);
    this.jaw.add(this.mouthMark);

    // 4. Articulated Ball-Joint Arms, Cuffs & Sculpted Hands
    const jointBallGeo = pool.track(new THREE.SphereGeometry(0.044 * buildScaleXZ, 12, 10));
    const upperArmGeo = pool.track(new THREE.CapsuleGeometry(0.042, 0.18, 8, 14));
    const cuffGeo = pool.track(new THREE.CylinderGeometry(0.044, 0.046, 0.034, 14));
    const foreArmGeo = pool.track(new THREE.CapsuleGeometry(0.036, 0.16, 8, 14));
    const palmGeo = pool.track(new THREE.SphereGeometry(0.04, 12, 10));
    const thumbGeo = pool.track(new THREE.CapsuleGeometry(0.013, 0.024, 6, 8));

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (0.19 * buildScaleXZ), 0.36, 0);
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

      const fore = new THREE.Mesh(foreArmGeo, isLabCoat ? torsoMat : skinMat);
      fore.position.set(0, -0.115, 0);
      fore.castShadow = true;
      elbow.add(fore);

      const cuff = new THREE.Mesh(cuffGeo, shirtMat);
      cuff.position.set(0, -0.205, 0);
      elbow.add(cuff);

      const hand = new THREE.Mesh(palmGeo, skinMat);
      hand.scale.set(0.85, 1.08, 0.68);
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
    const thighGeo = pool.track(new THREE.CapsuleGeometry(0.058 * buildScaleXZ, 0.31, 8, 14));
    const kneeGeo = pool.track(new THREE.SphereGeometry(0.052 * buildScaleXZ, 10, 10));
    const calfGeo = pool.track(new THREE.CapsuleGeometry(0.048 * buildScaleXZ, 0.32, 8, 14));
    const bootUpperGeo = pool.track(new THREE.CapsuleGeometry(0.052, 0.09, 8, 14));
    const bootSoleGeo = pool.track(new THREE.BoxGeometry(0.112, 0.028, 0.215));

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.094 * buildScaleXZ, -0.04, 0);
      this.hips.add(hip);

      const thigh = new THREE.Mesh(thighGeo, legsMat);
      thigh.position.set(0, -0.21, 0);
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);

      const kJoint = new THREE.Mesh(kneeGeo, isCrashDummy ? jointMat : legsMat);
      knee.add(kJoint);

      const calf = new THREE.Mesh(calfGeo, legsMat);
      calf.position.set(0, -0.21, 0);
      calf.castShadow = true;
      knee.add(calf);

      const boot = new THREE.Mesh(bootUpperGeo, jointMat);
      boot.rotation.x = Math.PI * 0.5;
      boot.scale.set(1.02, 1.0, 0.85);
      boot.position.set(0, -0.42, 0.036);
      boot.castShadow = true;
      knee.add(boot);

      const sole = new THREE.Mesh(bootSoleGeo, soleMat);
      sole.position.set(0, -0.446, 0.036);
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
    const breathe = deterministicWave(t, this.seed, 0.34, 1);
    const sway = deterministicWave(t, this.seed, 0.22, 2);

    // Natural contrapposto resting pose (never robotic T/I-pose!)
    this.hips.position.set(0, 0.92 + breathe * 0.008, 0);
    this.hips.rotation.set(0, sway * 0.03, 0);
    this.chest.rotation.set(breathe * 0.03, 0.06 + sway * 0.04, 0);
    this.neck.rotation.set(0, 0, 0);
    this.head.rotation.set(-0.03, -0.04 + sway * 0.05, 0);
    this.shoulderL.rotation.set(0.08, 0.05, 0.14);
    this.elbowL.rotation.set(-0.28, 0, 0);
    this.shoulderR.rotation.set(0.05, -0.05, -0.14);
    this.elbowR.rotation.set(-0.24, 0, 0);
    this.hipL.rotation.set(-0.03, 0, -0.02);
    this.kneeL.rotation.set(0.05, 0, 0);
    this.hipR.rotation.set(0.03, 0, 0.02);
    this.kneeR.rotation.set(0.03, 0, 0);
    this.browL.rotation.set(0, 0, 0.04);
    this.browR.rotation.set(0, 0, -0.04);

    const clipPhase = Math.min(1, Math.max(0, input.clipLocalSec * 2.2));

    switch (input.activeClip) {
      case "anxious_glance": {
        const glance = Math.sin(input.clipLocalSec * 3.2) * 0.38;
        this.head.rotation.y = glance;
        this.chest.rotation.y = 0.06 + glance * 0.32;
        this.shoulderR.rotation.set(-0.52 * clipPhase, -0.14, -0.12);
        this.elbowR.rotation.set(-0.88 * clipPhase, 0, 0);
        this.shoulderL.rotation.set(-0.22 * clipPhase, 0.12, 0.16);
        this.elbowL.rotation.set(-0.48 * clipPhase, 0, 0);
        this.browL.rotation.z = 0.22 * clipPhase;
        this.browR.rotation.z = -0.22 * clipPhase;
        break;
      }
      case "point_camera": {
        this.shoulderR.rotation.set(-1.16 * clipPhase, -0.16, -0.08);
        this.elbowR.rotation.set(-0.26, 0, 0);
        this.shoulderL.rotation.set(0.16 * clipPhase, 0.08, 0.18);
        this.elbowL.rotation.set(-0.52 * clipPhase, 0, 0);
        this.chest.rotation.y = -0.14 * clipPhase;
        this.browL.rotation.z = -0.14 * clipPhase;
        this.browR.rotation.z = 0.18 * clipPhase;
        break;
      }
      case "hold_inspect": {
        this.shoulderR.rotation.set(-0.74, 0.26, -0.08);
        this.elbowR.rotation.set(-0.96, 0, 0);
        this.shoulderL.rotation.set(-0.58, -0.22, 0.08);
        this.elbowL.rotation.set(-0.84, 0, 0);
        this.head.rotation.x = 0.2;
        this.browL.rotation.z = -0.12;
        this.browR.rotation.z = 0.12;
        break;
      }
      case "walk": {
        const stride = Math.sin(t * 5.4);
        this.hipL.rotation.x = stride * 0.48;
        this.kneeL.rotation.x = Math.max(0.05, -stride * 0.52);
        this.hipR.rotation.x = -stride * 0.48;
        this.kneeR.rotation.x = Math.max(0.05, stride * 0.52);
        this.shoulderL.rotation.x = -stride * 0.38;
        this.elbowL.rotation.x = -0.35 - Math.max(0, -stride) * 0.25;
        this.shoulderR.rotation.x = stride * 0.38;
        this.elbowR.rotation.x = -0.35 - Math.max(0, stride) * 0.25;
        this.hips.position.y = 0.92 + Math.abs(Math.cos(t * 5.4)) * 0.028;
        break;
      }
      case "dramatic_turn": {
        this.hips.rotation.y = clipPhase * 0.52;
        this.chest.rotation.y = clipPhase * 0.22;
        this.head.rotation.y = clipPhase * 0.28;
        this.shoulderR.rotation.set(-0.36 * clipPhase, -0.1, -0.18);
        this.elbowR.rotation.set(-0.62 * clipPhase, 0, 0);
        this.browL.rotation.z = -0.18 * clipPhase;
        this.browR.rotation.z = 0.18 * clipPhase;
        break;
      }
      default:
        break;
    }

    // Optional lookAt target head tracking
    if (input.lookAtWorldPos) {
      this.root.updateMatrixWorld(true);
      const headWorld = this.getHeadWorldPosition();
      const dx = input.lookAtWorldPos.x - headWorld.x;
      const dy = input.lookAtWorldPos.y - headWorld.y;
      const dz = input.lookAtWorldPos.z - headWorld.z;
      const targetYaw = Math.atan2(dx, dz) - this.root.rotation.y;
      const distXZ = Math.hypot(dx, dz) || 1;
      const targetPitch = -Math.atan2(dy, distXZ);
      this.head.rotation.y = Math.max(-0.85, Math.min(0.85, targetYaw * 0.65));
      this.head.rotation.x = Math.max(-0.45, Math.min(0.45, targetPitch * 0.6));
    }

    // Speaker-gated Life-Rig jaw & conversational gesture nod (0.000 rad when non-speaking!)
    if (input.isSpeakingThisActor && input.speechRms01 > 0.02) {
      const clampedRms = Math.min(1, input.speechRms01);
      this.jaw.rotation.x = clampedRms * 0.34;
      this.mouthMark.scale.set(0.95 + clampedRms * 0.25, 0.5 + clampedRms * 1.45, 0.55);
      this.head.rotation.x += Math.sin(t * 9.5) * clampedRms * 0.045;
      this.elbowL.rotation.x -= clampedRms * 0.12;
    } else {
      this.jaw.rotation.x = 0;
      this.mouthMark.scale.set(1, 0.45, 0.5);
    }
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
