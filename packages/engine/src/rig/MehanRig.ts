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
      options.bodyBuild === "slim" ? 0.88 : options.bodyBuild === "stocky" ? 1.16 : 1.0;

    const skinMat = pool.track(
      options.stylePack.createMaterial("skin", undefined, options.styleParams),
    );
    const torsoMat = pool.track(
      options.stylePack.createMaterial(
        costume.torsoRole,
        { tintHex: costume.torsoTintHex },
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
    const accentMat = pool.track(
      options.stylePack.createMaterial(
        costume.hasHelmetVisor ? "glass" : "metal",
        { tintHex: costume.hasHelmetVisor ? 0x38bdf8 : 0x0f172a },
        options.styleParams,
      ),
    );

    this.root = new THREE.Group();
    this.root.name = `actor-${options.actorId}`;

    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.92, 0);
    this.root.add(this.hips);

    const pelvisMesh = new THREE.Mesh(
      pool.track(new THREE.CylinderGeometry(0.13 * buildScaleXZ, 0.12 * buildScaleXZ, 0.14, 14)),
      legsMat,
    );
    pelvisMesh.scale.set(1.0, 1, 0.7);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hips.add(pelvisMesh);

    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.08, 0);
    this.hips.add(this.chest);

    const torsoMesh = new THREE.Mesh(
      pool.track(new THREE.CylinderGeometry(0.175 * buildScaleXZ, 0.145 * buildScaleXZ, 0.44, 16)),
      torsoMat,
    );
    torsoMesh.scale.set(1.08, 1, 0.74);
    torsoMesh.position.set(0, 0.22, 0);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chest.add(torsoMesh);

    const shoulderCapGeo = pool.track(new THREE.SphereGeometry(0.068 * buildScaleXZ, 12, 10));
    const capL = new THREE.Mesh(shoulderCapGeo, torsoMat);
    capL.position.set(-0.2 * buildScaleXZ, 0.4, 0);
    const capR = new THREE.Mesh(shoulderCapGeo, torsoMat);
    capR.position.set(0.2 * buildScaleXZ, 0.4, 0);
    this.chest.add(capL, capR);

    if (costume.hasCoatSkirt) {
      const coatSkirt = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.155 * buildScaleXZ, 0.195 * buildScaleXZ, 0.28, 16)),
        torsoMat,
      );
      coatSkirt.scale.set(1.08, 1, 0.78);
      coatSkirt.position.set(0, -0.06, 0);
      coatSkirt.castShadow = true;
      this.chest.add(coatSkirt);
    }

    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.43, 0);
    this.chest.add(this.neck);

    const neckMesh = new THREE.Mesh(
      pool.track(new THREE.CylinderGeometry(0.056, 0.066, 0.11, 12)),
      skinMat,
    );
    neckMesh.position.set(0, 0.04, 0);
    this.neck.add(neckMesh);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.08, 0);
    this.neck.add(this.head);

    const cranium = new THREE.Mesh(
      pool.track(new THREE.SphereGeometry(0.128, 20, 16)),
      skinMat,
    );
    cranium.scale.set(0.95, 1.06, 0.98);
    cranium.position.set(0, 0.115, 0);
    cranium.castShadow = true;
    this.head.add(cranium);

    const hairCapMat = pool.track(
      options.stylePack.createMaterial("fabric", { tintHex: 0x1e293b }, options.styleParams),
    );
    const hairCap = new THREE.Mesh(
      pool.track(new THREE.SphereGeometry(0.136, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      hairCapMat,
    );
    hairCap.scale.set(0.98, 1.08, 1.02);
    hairCap.position.set(0, 0.122, -0.01);
    hairCap.rotation.x = -0.22;
    this.head.add(hairCap);

    const eyeGeo = pool.track(new THREE.SphereGeometry(0.016, 8, 8));
    const eyeL = new THREE.Mesh(eyeGeo, accentMat);
    eyeL.position.set(-0.042, 0.12, 0.108);
    const eyeR = new THREE.Mesh(eyeGeo, accentMat);
    eyeR.position.set(0.042, 0.12, 0.108);
    this.head.add(eyeL, eyeR);

    if (costume.hasHelmetVisor) {
      const visor = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.22, 0.07, 0.06)),
        accentMat,
      );
      visor.position.set(0, 0.12, 0.11);
      this.head.add(visor);
    }

    // Articulated jaw for speaker-gated Life-Rig lip motion
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.055, 0.02);
    this.head.add(this.jaw);

    const jawMesh = new THREE.Mesh(
      pool.track(new THREE.BoxGeometry(0.11, 0.045, 0.11)),
      skinMat,
    );
    jawMesh.position.set(0, -0.02, 0.035);
    this.jaw.add(jawMesh);

    // Arms & hand grip sockets
    const upperArmGeo = pool.track(new THREE.CylinderGeometry(0.052, 0.045, 0.26, 10));
    const foreArmGeo = pool.track(new THREE.CylinderGeometry(0.044, 0.038, 0.24, 10));
    const handGeo = pool.track(new THREE.SphereGeometry(0.044, 10, 10));

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * (0.23 * buildScaleXZ), 0.4, 0);
      this.chest.add(shoulder);

      const upper = new THREE.Mesh(upperArmGeo, torsoMat);
      upper.position.set(0, -0.13, 0);
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.26, 0);
      shoulder.add(elbow);

      const fore = new THREE.Mesh(foreArmGeo, skinMat);
      fore.position.set(0, -0.12, 0);
      fore.castShadow = true;
      elbow.add(fore);

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.set(0, -0.25, 0);
      elbow.add(hand);

      const gripSocket = new THREE.Group();
      gripSocket.position.set(0, -0.26, 0.04);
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

    // Legs
    const legGeo = pool.track(new THREE.CylinderGeometry(0.068 * buildScaleXZ, 0.052, 0.86, 10));
    const shoeGeo = pool.track(new THREE.BoxGeometry(0.11, 0.07, 0.22));

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.095 * buildScaleXZ, -0.04, 0);
      this.hips.add(hip);

      const leg = new THREE.Mesh(legGeo, legsMat);
      leg.position.set(0, -0.43, 0);
      leg.castShadow = true;
      hip.add(leg);

      const shoe = new THREE.Mesh(shoeGeo, accentMat);
      shoe.position.set(0, -0.845, 0.04);
      shoe.castShadow = true;
      hip.add(shoe);

      return hip;
    };

    this.hipL = buildLeg(-1);
    this.hipR = buildLeg(1);
  }

  evaluateAt(input: PoseEvalInput): void {
    const t = input.timeSec;
    const breathe = deterministicWave(t, this.seed, 0.28, 1);
    const sway = deterministicWave(t, this.seed, 0.19, 2);

    // Reset baseline transforms deterministically (never accumulate across frames!)
    this.hips.position.set(0, 0.92 + breathe * 0.006, 0);
    this.hips.rotation.set(0, 0, 0);
    this.chest.rotation.set(breathe * 0.025, sway * 0.03, 0);
    this.neck.rotation.set(0, 0, 0);
    this.head.rotation.set(0, sway * 0.04, 0);
    this.shoulderL.rotation.set(0.06, 0, 0.12);
    this.elbowL.rotation.set(-0.18, 0, 0);
    this.shoulderR.rotation.set(0.06, 0, -0.12);
    this.elbowR.rotation.set(-0.18, 0, 0);
    this.hipL.rotation.set(0, 0, 0);
    this.hipR.rotation.set(0, 0, 0);

    const clipPhase = Math.min(1, Math.max(0, input.clipLocalSec * 2.2));

    switch (input.activeClip) {
      case "anxious_glance": {
        const glance = Math.sin(input.clipLocalSec * 3.4) * 0.36;
        this.head.rotation.y = glance;
        this.chest.rotation.y = glance * 0.28;
        this.shoulderR.rotation.x = -0.45 * clipPhase;
        this.elbowR.rotation.x = -0.75 * clipPhase;
        break;
      }
      case "point_camera": {
        this.shoulderR.rotation.set(-1.18 * clipPhase, -0.15, -0.1);
        this.elbowR.rotation.set(-0.22, 0, 0);
        this.chest.rotation.y = -0.12 * clipPhase;
        break;
      }
      case "hold_inspect": {
        this.shoulderR.rotation.set(-0.72, 0.24, -0.08);
        this.elbowR.rotation.set(-0.92, 0, 0);
        this.head.rotation.x = 0.22;
        break;
      }
      case "walk": {
        const stride = Math.sin(t * 5.2);
        this.hipL.rotation.x = stride * 0.45;
        this.hipR.rotation.x = -stride * 0.45;
        this.shoulderL.rotation.x = -stride * 0.35;
        this.shoulderR.rotation.x = stride * 0.35;
        this.hips.position.y = 0.92 + Math.abs(Math.cos(t * 5.2)) * 0.025;
        break;
      }
      case "dramatic_turn": {
        this.hips.rotation.y = clipPhase * 0.55;
        this.head.rotation.y = clipPhase * 0.25;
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

    // Speaker-gated Life-Rig jaw & conversational head nod (0.000 rad when non-speaking!)
    if (input.isSpeakingThisActor && input.speechRms01 > 0.02) {
      const clampedRms = Math.min(1, input.speechRms01);
      this.jaw.rotation.x = clampedRms * 0.34;
      this.head.rotation.x += Math.sin(t * 9.5) * clampedRms * 0.04;
    } else {
      this.jaw.rotation.x = 0;
    }
  }

  getHeadWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.head.getWorldPosition(target);
    target.y += 0.11;
    return target;
  }

  getChestWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    this.chest.getWorldPosition(target);
    target.y += 0.22;
    return target;
  }

  getHandWorldTransform(hand: "left" | "right"): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
    this.root.updateMatrixWorld(true);
    const socket = hand === "left" ? this.gripSocketL : this.gripSocketR;
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    socket.getWorldPosition(position);
    socket.getWorldQuaternion(quaternion);
    return { position, quaternion };
  }
}
