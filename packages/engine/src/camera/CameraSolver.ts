import {
  type CameraKeyframe,
  type EpisodeWordMap,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import * as THREE from "three";
import { deterministicWave } from "../math/DeterministicRng.js";
import type { SolvedSceneLayout } from "../placement/SocketSolver.js";

export interface SolvedCameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fovDeg: number;
  activeKeyframeId: string;
}

function solveRawKeyframePose(
  kf: CameraKeyframe,
  layout: SolvedSceneLayout,
  canvasFormat: SceneDocumentV1["canvasFormat"],
  dynamicEntityPositions?: ReadonlyMap<string, THREE.Vector3>,
): { position: THREE.Vector3; target: THREE.Vector3; fovDeg: number } {
  if (kf.framing.kind === "manual") {
    return {
      position: new THREE.Vector3(...kf.framing.position),
      target: new THREE.Vector3(...kf.framing.target),
      fovDeg: kf.framing.fovDeg,
    };
  }

  const subjectId = kf.framing.subjectId;
  const solved = layout.entities.get(subjectId);
  const dynPos = dynamicEntityPositions?.get(subjectId);

  const basePos = dynPos
    ? dynPos.clone()
    : solved
      ? new THREE.Vector3(...solved.position)
      : new THREE.Vector3(0, 0, 0);
  const height = solved ? solved.dimensions[1] * solved.scale : 1.6;
  const baseYawRad = solved ? (solved.rotationDeg[1] * Math.PI) / 180 : 0;
  const orbitRad = baseYawRad + (kf.framing.orbitDeg * Math.PI) / 180;
  // Widen pullback slightly on vertical 9:16 so horizontal scene context & companion props fit comfortably
  const portraitPullback = canvasFormat === "9:16" ? 1.28 : 1.0;

  let dist = 2.8;
  let camYOffset = height * 0.88;
  let targetYOffset = height * 0.78;
  let resolvedFovDeg = kf.framing.fovDeg;
  let resolvedOrbitRad = orbitRad;

  switch (kf.framing.shot) {
    case "establishing_wide":
      dist = 5.2 * portraitPullback;
      camYOffset = 2.15;
      targetYOffset = height * 0.62;
      break;
    case "medium_two_shot":
      dist = 3.35 * portraitPullback;
      camYOffset = 1.52;
      targetYOffset = height * 0.72;
      break;
    case "over_shoulder":
      dist = 1.95 * portraitPullback;
      camYOffset = 1.64;
      targetYOffset = height * 0.86;
      break;
    case "low_angle_close_up":
      dist = 1.65 * portraitPullback;
      camYOffset = height * 0.72;
      targetYOffset = height * 0.88;
      break;
    case "macro_prop":
      dist = Math.max(0.65, height * 2.1) * portraitPullback;
      camYOffset = height * 0.75;
      targetYOffset = height * 0.5;
      break;
    case "top_down":
      dist = 0.6;
      camYOffset = Math.max(3.6, height + 2.5);
      targetYOffset = height * 0.4;
      break;
    case "isometric_telephoto":
      resolvedFovDeg = kf.framing.fovDeg === 38 ? 14 : Math.min(18, kf.framing.fovDeg);
      dist = 11.8 * portraitPullback;
      camYOffset = 7.8 * portraitPullback;
      targetYOffset = height * 0.48;
      if (kf.framing.orbitDeg === 0) {
        resolvedOrbitRad = baseYawRad + Math.PI * 0.25;
      }
      break;
  }

  // On medium_two_shot or isometric_telephoto, subtly bias target X toward scene centroid
  let biasX = 0;
  if (
    (kf.framing.shot === "medium_two_shot" || kf.framing.shot === "isometric_telephoto") &&
    layout.entities.size > 1
  ) {
    let sumX = 0;
    for (const ent of layout.entities.values()) sumX += ent.position[0];
    const meanX = sumX / layout.entities.size;
    biasX = (meanX - basePos.x) * 0.46;
  }

  const target = new THREE.Vector3(basePos.x + biasX, basePos.y + targetYOffset, basePos.z);
  const position = new THREE.Vector3(
    basePos.x + biasX * 0.5 + Math.sin(resolvedOrbitRad) * dist,
    Math.max(0.22, basePos.y + camYOffset),
    basePos.z + Math.cos(resolvedOrbitRad) * dist,
  );

  return {
    position,
    target,
    fovDeg: resolvedFovDeg,
  };
}

/**
 * Pulls the camera forward along the target->camera ray if an environment wall box blocks line of sight.
 */
function pullInCameraAgainstWalls(
  target: THREE.Vector3,
  position: THREE.Vector3,
  wallBoxes: readonly THREE.Box3[],
  enablePullIn = true,
): THREE.Vector3 {
  if (!enablePullIn || wallBoxes.length === 0) return position;
  const dir = position.clone().sub(target);
  const fullDist = dir.length();
  if (fullDist < 0.05) return position;
  dir.divideScalar(fullDist);

  const ray = new THREE.Ray(target, dir);
  const hitPoint = new THREE.Vector3();
  let minHitDist = fullDist;

  for (const box of wallBoxes) {
    // Only pull in when target is OUTSIDE the wall box and the camera segment crosses into it
    if (box.containsPoint(target)) continue;
    if (ray.intersectBox(box, hitPoint)) {
      const d = target.distanceTo(hitPoint);
      if (d > 0.15 && d < minHitDist) {
        minHitDist = Math.max(0.35, d - 0.18);
      }
    }
  }

  if (minHitDist < fullDist) {
    return target.clone().addScaledVector(dir, minHitDist);
  }
  return position;
}

export function evaluateCameraAt(options: {
  scene: SceneDocumentV1;
  wordMap: EpisodeWordMap;
  layout: SolvedSceneLayout;
  timeSec: number;
  wallBoxes?: readonly THREE.Box3[];
  dynamicEntityPositions?: ReadonlyMap<string, THREE.Vector3>;
  autoPullInPresets?: boolean;
}): SolvedCameraPose {
  const { scene, wordMap, layout, timeSec, wallBoxes = [], dynamicEntityPositions } = options;
  const autoPullIn = options.autoPullInPresets !== false;

  const timed = scene.cameraTrack
    .map((kf) => ({
      kf,
      sec: resolveTimeAnchor(kf.at, wordMap).sec,
    }))
    .sort((a, b) => a.sec - b.sec);

  const first = timed[0]!;
  let idxA = 0;
  for (let i = 0; i < timed.length; i += 1) {
    if (timed[i]!.sec <= timeSec + 1e-6) {
      idxA = i;
    } else {
      break;
    }
  }
  const idxB = Math.min(timed.length - 1, idxA + 1);
  const entryA = timed[idxA] ?? first;
  const entryB = timed[idxB] ?? entryA;

  const poseA = solveRawKeyframePose(entryA.kf, layout, scene.canvasFormat, dynamicEntityPositions);
  const poseB = solveRawKeyframePose(entryB.kf, layout, scene.canvasFormat, dynamicEntityPositions);

  let alpha = 0;
  const span = entryB.sec - entryA.sec;
  if (idxB !== idxA && span > 0.05) {
    // Smooth ease over the final 0.85s leading into the next keyframe (or full span if shorter)
    const transDur = Math.min(span, 0.85);
    const transStart = entryB.sec - transDur;
    if (timeSec > transStart) {
      const rawT = Math.min(1, Math.max(0, (timeSec - transStart) / transDur));
      alpha = rawT * rawT * (3 - 2 * rawT);
    }
  }

  const target = poseA.target.clone().lerp(poseB.target, alpha);
  let position = poseA.position.clone().lerp(poseB.position, alpha);
  const fovDeg = poseA.fovDeg + (poseB.fovDeg - poseA.fovDeg) * alpha;

  // Automatic wall pull-in applies to preset shots; manual keyframes preserve explicit coordinates
  // so MathSafeZoneLinter can catch manual cameras deliberately placed behind walls!
  if (entryA.kf.framing.kind === "preset" && autoPullIn) {
    position = pullInCameraAgainstWalls(target, position, wallBoxes, true);
  }

  // Deterministic seeded camera breathing / impact shake
  const shake = entryA.kf.shakePreset;
  if (shake !== "none") {
    const amp =
      shake === "impact" ? 0.055 : shake === "tense_pulse" ? 0.022 : 0.009;
    const freq = shake === "impact" ? 8.5 : shake === "tense_pulse" ? 1.8 : 0.45;
    position.x += deterministicWave(timeSec, scene.seed, freq, 10) * amp;
    position.y += deterministicWave(timeSec, scene.seed, freq * 1.15, 11) * amp * 0.75;
  }

  // Seamless loopBridge whip_pan over the final 0.25s back toward keyframe 0
  const totalSec = wordMap.totalDurationSec;
  if (scene.loopBridge === "whip_pan" && totalSec > 1.5 && timeSec > totalSec - 0.25) {
    const bridgeT = Math.min(1, (timeSec - (totalSec - 0.25)) / 0.25);
    const smoothBridge = bridgeT * bridgeT * (3 - 2 * bridgeT);
    const pose0 = solveRawKeyframePose(first.kf, layout, scene.canvasFormat, dynamicEntityPositions);
    position.lerp(pose0.position, smoothBridge);
    target.lerp(pose0.target, smoothBridge);
  }

  return {
    position,
    target,
    fovDeg,
    activeKeyframeId: entryA.kf.id,
  };
}
