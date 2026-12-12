import {
  type CameraKeyframe,
  type EpisodeWordMap,
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import * as THREE from "three";
import { easeDirector, settleDirector } from "../math/AnimationDirectorKinematics.js";
import { deterministicWave } from "../math/DeterministicRng.js";
import { type SolvedSceneLayout, solveActPlacements } from "../placement/SocketSolver.js";
import { getActSceneryBoxes, getEnvironmentWallBoxes } from "../world/KitbashCore.js";
import { FIT_SOLVED_SHOTS, solveFitPose } from "./FitCameraSolver.js";

export interface SolvedCameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fovDeg: number;
  activeKeyframeId: string;
  focusTargetIdA?: string;
  focusTargetIdB?: string;
  focusBlendAlpha?: number;
  /** Dutch angle: the frame's roll, degrees. */
  rollDeg?: number;
  /** A frame drawn over the image (binoculars, keyhole, scope, viewfinder). */
  mask?: "binocular" | "keyhole" | "scope" | "viewfinder";
  /** A cut being made with an effect: its kind and progress through its window (0..1). */
  cutTransition?: { kind: "whip" | "flash" | "match" | "time"; progress01: number };
}

/**
 * Each effect's window around a cut (seconds before, seconds after): a whip blurs through the
 * cut, a flash peaks just after it, a time jump plays its clock over the new shot's opening.
 */
export const CUT_TRANSITION_WINDOW: Record<"whip" | "flash" | "match" | "time", readonly [number, number]> = {
  whip: [0.14, 0.14],
  flash: [0.05, 0.3],
  match: [0, 0.2],
  time: [0.1, 0.9],
};

function solveRawKeyframePose(
  kf: CameraKeyframe,
  layout: SolvedSceneLayout,
  canvasFormat: SceneDocumentV1["canvasFormat"],
  dynamicEntityPositions?: ReadonlyMap<string, THREE.Vector3>,
  shotProgress01 = 0,
  fit?: { wallBoxes: readonly THREE.Box3[]; sceneryBoxes?: readonly THREE.Box3[] },
  move?: { progress01: number; durationSec: number; planLayouts?: readonly [SolvedSceneLayout, SolvedSceneLayout, SolvedSceneLayout] },
): { position: THREE.Vector3; target: THREE.Vector3; fovDeg: number } {
  if (fit && kf.framing.kind === "preset" && FIT_SOLVED_SHOTS.has(kf.framing.shot)) {
    return solveFitPose(kf.framing, layout, canvasFormat, {
      ...(dynamicEntityPositions ? { dynamicEntityPositions } : {}),
      ...(move?.planLayouts ? { planLayouts: move.planLayouts } : {}),
      shotProgress01,
      ...(move ? { moveProgress01: move.progress01, shotDurationSec: move.durationSec } : {}),
      wallBoxes: fit.wallBoxes,
      ...(fit.sceneryBoxes ? { sceneryBoxes: fit.sceneryBoxes } : {}),
    });
  }
  if (kf.framing.kind === "manual") {
    const rawPos = new THREE.Vector3(...kf.framing.position);
    const target = new THREE.Vector3(...kf.framing.target);
    // Automatic `9:16` horizontal-FOV pullback on manual shots so 16:9 telephoto shots never crop characters on portrait screens!
    if (canvasFormat === "9:16") {
      const offset = rawPos.clone().sub(target);
      const dist = offset.length();
      if (dist > 0.25) {
        const pullback = kf.framing.fovDeg <= 28 ? 1.42 : 1.28;
        rawPos.copy(target).addScaledVector(offset, pullback);
      }
    }
    return {
      position: rawPos,
      target,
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
  const frontOffsetDeg = solved?.kind === "prop" ? (solved.frontYawOffsetDeg ?? 0) : 0;
  const baseYawRad = solved ? ((solved.rotationDeg[1] + frontOffsetDeg) * Math.PI) / 180 : 0;
  const orbitRad = baseYawRad + (kf.framing.orbitDeg * Math.PI) / 180;

  // Narrower `34°` cinematic lens (`template_3d.html:88` parity) when default `38°` is used,
  // paired with proportional pullback (`1.12x`) so portraits look flattering without clipping safe zones!
  const isDefaultFov = Math.abs(kf.framing.fovDeg - 38) < 0.01;
  let resolvedFovDeg = isDefaultFov ? 34 : kf.framing.fovDeg;
  const lensCompressionPullback = isDefaultFov ? 1.12 : 1.0;
  const portraitPullback = (canvasFormat === "9:16" ? 1.28 : 1.0) * lensCompressionPullback;

  let dist = 2.8;
  let camYOffset = height * 0.88;
  let targetYOffset = height * 0.78;
  let resolvedOrbitRad = orbitRad;

  switch (kf.framing.shot) {
    case "establishing_wide":
      dist = 5.25 * portraitPullback;
      camYOffset = 2.12;
      targetYOffset = height * 0.62;
      break;
    case "medium_two_shot":
      dist = 3.38 * portraitPullback;
      camYOffset = 1.5;
      targetYOffset = height * 0.73;
      break;
    case "over_shoulder": {
      // True Actor -> Target Over-The-Shoulder geometry when framing a prop (never slices actor's head off-corner!)
      if (solved?.kind === "prop") {
        let nearestActor: { pos: THREE.Vector3; height: number } | null = null;
        let bestDist = Infinity;
        for (const ent of layout.entities.values()) {
          if (ent.kind !== "actor" || ent.visible === false) continue;
          const aPos = new THREE.Vector3(...ent.position);
          const d = aPos.distanceTo(basePos);
          if (d < bestDist && d > 0.15) {
            bestDist = d;
            nearestActor = { pos: aPos, height: ent.dimensions[1] * ent.scale };
          }
        }
        if (nearestActor) {
          const toTarget = basePos.clone().sub(nearestActor.pos);
          const dirXZ = new THREE.Vector3(toTarget.x, 0, toTarget.z).normalize();
          const rightXZ = new THREE.Vector3(-dirXZ.z, 0, dirXZ.x);
          const sideSign = kf.framing.orbitDeg >= 0 ? 1 : -1;
          const shoulderPos = nearestActor.pos
            .clone()
            .addScaledVector(dirXZ, -0.85 * portraitPullback)
            .addScaledVector(rightXZ, sideSign * 0.44);
          shoulderPos.y = nearestActor.pos.y + nearestActor.height * 0.88;
          const lookTarget = basePos.clone();
          lookTarget.y += Math.max(0.18, height * 0.55);
          return { position: shoulderPos, target: lookTarget, fovDeg: resolvedFovDeg };
        }
      }
      dist = 2.08 * portraitPullback;
      camYOffset = 1.56;
      targetYOffset = height * 0.82;
      break;
    }
    case "low_angle_close_up":
      dist = 1.72 * portraitPullback;
      camYOffset = height * 0.69;
      targetYOffset = height * 0.79;
      break;
    case "macro_prop":
      dist = Math.max(0.68, height * 2.15) * portraitPullback;
      camYOffset = height * 0.75;
      targetYOffset = height * 0.5;
      break;
    case "top_down":
      // Cinematic 3/4 High Crane angle (replaces legacy 90-deg straight-down scalp view!)
      dist = 3.25 * portraitPullback;
      camYOffset = Math.max(3.15, height + 2.05);
      targetYOffset = height * 0.56;
      break;
    case "follow_spline": {
      // reference-short Long-Take tracking camera riding smoothly alongside a spline vehicle/actor
      const tang = solved?.travelTangent;
      const travelYaw = tang ? Math.atan2(tang[0], tang[2]) : baseYawRad;
      resolvedOrbitRad = travelYaw + ((kf.framing.orbitDeg || 64) * Math.PI) / 180;
      const propMaxHoriz = solved
        ? Math.max(solved.dimensions[0], solved.dimensions[2]) * solved.scale
        : 0;
      const desiredDist = Math.max(height * 2.35, propMaxHoriz * 0.96);
      dist = Math.max(2.9, Math.min(10.6, desiredDist)) * portraitPullback;
      camYOffset = Math.max(1.25, height * 0.92);
      targetYOffset = height * 0.52;
      break;
    }
    case "telephoto_chase": {
      // reference-short signature telephoto lens (`FOV 23°` default): compresses valley + train scale dramatically!
      resolvedFovDeg = isDefaultFov ? 23 : Math.min(30, kf.framing.fovDeg);
      const tang = solved?.travelTangent;
      const travelYaw = tang ? Math.atan2(tang[0], tang[2]) : baseYawRad;
      resolvedOrbitRad = travelYaw + ((kf.framing.orbitDeg || 52) * Math.PI) / 180;
      const telePullback = (canvasFormat === "9:16" ? 1.42 : 1.0) * (23 / Math.max(14, resolvedFovDeg));
      dist = Math.max(8.8, Math.min(18.5, height * 4.4)) * telePullback;
      camYOffset = Math.max(2.9, height * 1.25);
      targetYOffset = height * 0.54;
      break;
    }
    case "crane_reveal": {
      // Continuous ascending crane boom: sweeps from intimate detail up to full valley/corridor overview!
      const u = Math.max(0, Math.min(1, shotProgress01));
      const propMaxHoriz = solved
        ? Math.max(solved.dimensions[0], solved.dimensions[2]) * solved.scale
        : 0;
      const baseCraneDist = Math.max(3.4, Math.min(7.8, propMaxHoriz * 0.85));
      dist = (baseCraneDist + u * 8.2) * portraitPullback;
      camYOffset = Math.max(1.55, height * 0.95) + u * 5.2;
      targetYOffset = height * (0.62 - u * 0.14);
      resolvedOrbitRad = orbitRad + u * 0.28;
      break;
    }
    case "valley_aerial":
      dist = 14.2 * portraitPullback;
      camYOffset = 8.4 * portraitPullback;
      targetYOffset = height * 0.45;
      if (kf.framing.orbitDeg === 0) {
        resolvedOrbitRad = baseYawRad + 0.34;
      }
      break;
    case "isometric_telephoto":
      resolvedFovDeg = isDefaultFov ? 14 : Math.min(18, kf.framing.fovDeg);
      dist = 11.8 * (canvasFormat === "9:16" ? 1.28 : 1.0);
      camYOffset = 7.8 * (canvasFormat === "9:16" ? 1.28 : 1.0);
      targetYOffset = height * 0.48;
      if (kf.framing.orbitDeg === 0) {
        resolvedOrbitRad = baseYawRad + Math.PI * 0.25;
      }
      break;
  }

  // On establishing_wide, medium_two_shot or isometric_telephoto, subtly bias target X toward visible scene centroid
  // while clamping by canvas aspect ratio so narrow 9:16 portrait frames never push the primary subject off-screen!
  let biasX = 0;
  if (
    (kf.framing.shot === "establishing_wide" ||
      kf.framing.shot === "medium_two_shot" ||
      kf.framing.shot === "isometric_telephoto") &&
    layout.entities.size > 1
  ) {
    let sumX = 0;
    let visCount = 0;
    for (const ent of layout.entities.values()) {
      if (ent.visible === false) continue;
      sumX += ent.position[0];
      visCount += 1;
    }
    if (visCount > 1) {
      const meanX = sumX / visCount;
      const rawBiasX = (meanX - basePos.x) * 0.45;
      const maxBiasX =
        canvasFormat === "9:16"
          ? kf.framing.shot === "establishing_wide"
            ? 0.42
            : 0.22
          : 0.9;
      biasX = Math.max(-maxBiasX, Math.min(maxBiasX, rawBiasX));
    }
  }

  // Rule-of-Thirds widescreen offset when framing a single hero subject on 16:9 so scenery breathes naturally
  if (
    canvasFormat === "16:9" &&
    Math.abs(biasX) < 0.04 &&
    (kf.framing.shot === "establishing_wide" || kf.framing.shot === "medium_two_shot")
  ) {
    biasX = kf.framing.orbitDeg >= 0 ? 0.22 : -0.22;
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

type ShotLayouts = readonly [SolvedSceneLayout, SolvedSceneLayout, SolvedSceneLayout];
/** Layouts at each shot's start, middle and end, per scene and word map: what its move is planned on. */
const shotPlanLayoutCache = new WeakMap<SceneDocumentV1, WeakMap<EpisodeWordMap, Map<string, ShotLayouts>>>();

function shotPlanLayouts(scene: SceneDocumentV1, wordMap: EpisodeWordMap, kfId: string, startSec: number, spanSec: number): ShotLayouts {
  let byMap = shotPlanLayoutCache.get(scene);
  if (!byMap) shotPlanLayoutCache.set(scene, (byMap = new WeakMap()));
  let byKf = byMap.get(wordMap);
  if (!byKf) byMap.set(wordMap, (byKf = new Map()));
  const key = `${kfId}|${startSec.toFixed(3)}|${spanSec.toFixed(3)}`;
  let layouts = byKf.get(key);
  if (!layouts) {
    const at = (sec: number) => {
      const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wordMap, sec);
      return solveActPlacements(scene, activeAct, actLocalSec);
    };
    layouts = [at(startSec + spanSec * 0.02), at(startSec + spanSec * 0.5), at(startSec + spanSec * 0.98)] as const;
    byKf.set(key, layouts);
  }
  return layouts;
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

  const totalSec = Math.max(1.5, wordMap.totalDurationSec);
  const shotEndSec = idxB !== idxA ? entryB.sec : totalSec;
  const shotSpan = Math.max(0.4, shotEndSec - entryA.sec);
  const shotProgressA = easeDirector((timeSec - entryA.sec) / shotSpan, "inOutSine");
  const fitted = scene.cameraSolver === "fit";
  const sceneryBoxes = fitted
    ? getActSceneryBoxes(resolveActiveSceneActAtTime(scene, wordMap, timeSec).activeAct.environment)
    : [];
  const fit = fitted ? { wallBoxes, sceneryBoxes } : undefined;

  // Continuous moves run at a constant speed through the shot (a cut, not an ease, ends them).
  const linA = Math.max(0, Math.min(1, (timeSec - entryA.sec) / shotSpan));
  const poseA = solveRawKeyframePose(
    entryA.kf,
    layout,
    scene.canvasFormat,
    dynamicEntityPositions,
    shotProgressA,
    fit,
    {
      progress01: linA,
      durationSec: shotSpan,
      ...(fitted ? { planLayouts: shotPlanLayouts(scene, wordMap, entryA.kf.id, entryA.sec, shotSpan) } : {}),
    },
  );
  const spanB = Math.max(0.4, (idxB + 1 < timed.length ? timed[idxB + 1]!.sec : totalSec) - entryB.sec);
  const poseB = solveRawKeyframePose(
    entryB.kf,
    layout,
    scene.canvasFormat,
    dynamicEntityPositions,
    0,
    fit,
    {
      progress01: 0,
      durationSec: spanB,
      ...(fitted ? { planLayouts: shotPlanLayouts(scene, wordMap, entryB.kf.id, entryB.sec, spanB) } : {}),
    },
  );

  // Continuous one-way eased shot push-in (`5.5%` `inOutSine` drift across active shot span,
  // `animation_director` rule: camera never freezes dead mid-shot and never reverses direction!)
  if (
    entryA.kf.framing.kind === "preset" &&
    !(fitted && entryA.kf.framing.move) &&
    entryA.kf.framing.shot !== "crane_reveal" &&
    entryA.kf.framing.shot !== "follow_spline"
  ) {
    poseA.position.lerp(poseA.target, shotProgressA * 0.055);
    // Subtle one-way lateral parallax drift on widescreen shots so 3-depth foreground/midground/background breathe
    if (scene.canvasFormat === "16:9" && entryA.kf.framing.shot !== "top_down") {
      const driftSign = entryA.kf.framing.orbitDeg >= 0 ? 1 : -1;
      poseA.position.x += (shotProgressA - 0.5) * 0.14 * driftSign;
    }
  }
  // Match `entryB` initial `shotProgress = 0` lateral offset so `alpha -> 1` blends seamlessly with 0cm pop at cut!
  if (
    idxB !== idxA &&
    entryB.kf.framing.kind === "preset" &&
    !(fitted && entryB.kf.framing.move) &&
    entryB.kf.framing.shot !== "crane_reveal" &&
    entryB.kf.framing.shot !== "follow_spline" &&
    scene.canvasFormat === "16:9" &&
    entryB.kf.framing.shot !== "top_down"
  ) {
    const driftSignB = entryB.kf.framing.orbitDeg >= 0 ? 1 : -1;
    poseB.position.x += -0.5 * 0.14 * driftSignB;
  }

  let alpha = 0;
  const span = entryB.sec - entryA.sec;
  const actAtA = resolveActiveSceneActAtTime(scene, wordMap, entryA.sec).activeAct.id;
  const actAtB = resolveActiveSceneActAtTime(scene, wordMap, entryB.sec).activeAct.id;
  const sameSceneAct = actAtA === actAtB;

  const glides = entryB.kf.transition ? entryB.kf.transition === "glide" : !fitted;
  if (idxB !== idxA && span > 0.05 && sameSceneAct && glides) {
    const transDur = Math.min(span, 0.85);
    const transStart = entryB.sec - transDur;
    if (timeSec > transStart) {
      const rawT = Math.min(1, Math.max(0, (timeSec - transStart) / transDur));
      alpha = easeDirector(rawT, "inOutSine");
    }
  }

  const target = poseA.target.clone().lerp(poseB.target, alpha);
  let position = poseA.position.clone().lerp(poseB.position, alpha);
  let fovDeg = poseA.fovDeg + (poseB.fovDeg - poseA.fovDeg) * alpha;

  // Automatic wall pull-in applies to preset shots; manual keyframes preserve explicit coordinates
  // so MathSafeZoneLinter can catch manual cameras deliberately placed behind walls!
  // When pulling a telephoto/isometric preset camera inside an enclosed room, widen FOV proportionally
  // so the framed vertical stage height remains constant instead of zooming into the floor.
  const usesPresetFraming =
    entryA.kf.framing.kind === "preset" || (alpha > 0 && entryB.kf.framing.kind === "preset");
  if (usesPresetFraming && autoPullIn && !fitted) {
    const origDist = position.distanceTo(target);
    position = pullInCameraAgainstWalls(target, position, wallBoxes, true);
    const pulledDist = position.distanceTo(target);
    if (origDist > 0.5 && pulledDist < origDist * 0.85 && pulledDist > 0.25) {
      const halfFovRad = (fovDeg * Math.PI) / 360;
      const compensatedDeg =
        (2 * Math.atan(Math.tan(halfFovRad) * (origDist / pulledDist)) * 180) / Math.PI;
      fovDeg = Math.min(45, Math.max(fovDeg, compensatedDeg));
    }
  }

  // Subtle `clay_drop` landing camera reaction bump at t = 0.26..0.65s (`cueMotion` weight)
  if (scene.introTransition === "clay_drop" && timeSec >= 0.26 && timeSec <= 0.75) {
    position.y -= settleDirector(timeSec - 0.26, 18.0, 8.5) * 0.018;
  }

  // Crisp whip-settle punctuation when entering a `whip_pan` scene act (`act.index >= 1`)
  const curActState = resolveActiveSceneActAtTime(scene, wordMap, timeSec);
  if (
    curActState.activeAct.index >= 1 &&
    curActState.activeAct.transition === "whip_pan" &&
    curActState.actLocalSec <= 0.36
  ) {
    position.x += settleDirector(curActState.actLocalSec, 14.0, 9.5) * 0.18;
  }

  // Deterministic seeded camera breathing / impact shake
  const shake = entryA.kf.shakePreset;
  if (shake !== "none") {
    const amp =
      shake === "impact" ? 0.052 : shake === "tense_pulse" ? 0.02 : 0.0075;
    const freq = shake === "impact" ? 8.5 : shake === "tense_pulse" ? 1.8 : 0.42;
    position.x += deterministicWave(timeSec, scene.seed, freq, 10) * amp;
    position.y += deterministicWave(timeSec, scene.seed, freq * 1.15, 11) * amp * 0.75;
  }

  // Seamless loopBridge whip_pan over the final 0.25s back toward Act 0 keyframe 0
  if (scene.loopBridge === "whip_pan" && totalSec > 1.5 && timeSec > totalSec - 0.25) {
    const bridgeT = Math.min(1, (timeSec - (totalSec - 0.25)) / 0.25);
    const smoothBridge = easeDirector(bridgeT, "inOut");
    const act0 = resolveEffectiveSceneActs(scene, wordMap)[0];
    const layout0 =
      act0 && scene.scenes.length > 0 ? solveActPlacements(scene, act0, 0) : layout;
    const pose0 = solveRawKeyframePose(
      first.kf,
      layout0,
      scene.canvasFormat,
      scene.scenes.length > 0 ? undefined : dynamicEntityPositions,
    );
    if (first.kf.framing.kind === "preset") {
      if (scene.canvasFormat === "16:9" && first.kf.framing.shot !== "top_down") {
        const driftSign0 = first.kf.framing.orbitDeg >= 0 ? 1 : -1;
        pose0.position.x -= 0.07 * driftSign0;
      }
      if (autoPullIn) {
        const walls0 = act0 ? getEnvironmentWallBoxes(act0.environment.builder) : wallBoxes;
        pose0.position = pullInCameraAgainstWalls(pose0.target, pose0.position, walls0, true);
      }
    }
    position.lerp(pose0.position, smoothBridge);
    target.lerp(pose0.target, smoothBridge);
  }

  // Cuts with an effect: the window straddles the cut into the shot that asked for it.
  let cutTransition: SolvedCameraPose["cutTransition"];
  for (const [entry, prev] of [
    [entryA, timed[idxA - 1]],
    [entryB, entryA],
  ] as const) {
    const kind = entry.kf.transition;
    if (!prev || entry === prev || (kind !== "whip" && kind !== "flash" && kind !== "match" && kind !== "time")) continue;
    const [before, after] = CUT_TRANSITION_WINDOW[kind];
    if (timeSec >= entry.sec - before && timeSec <= entry.sec + after) {
      cutTransition = { kind, progress01: (timeSec - (entry.sec - before)) / Math.max(1e-3, before + after) };
    }
  }
  // A whip pan swings the lens hard sideways through the cut (the blur hides the swing).
  if (cutTransition?.kind === "whip") {
    const p = cutTransition.progress01;
    const swing = (p < 0.5 ? p : p - 1) * 1.1;
    const dir = target.clone().sub(position).applyAxisAngle(new THREE.Vector3(0, 1, 0), swing);
    target.copy(position).add(dir);
  }

  const presetA = entryA.kf.framing.kind === "preset" ? entryA.kf.framing : undefined;
  const presetB = entryB.kf.framing.kind === "preset" ? entryB.kf.framing : undefined;
  const rollDeg = (presetA?.dutchDeg ?? 0) * (1 - alpha) + (presetB?.dutchDeg ?? 0) * alpha;
  const maskKind = presetA?.mask && presetA.mask !== "none" ? presetA.mask : undefined;

  // Rack focus: the shot opens sharp on one thing and pulls focus to its subject.
  if (presetA?.rackFromId && alpha === 0) {
    const t = timeSec - entryA.sec;
    const k = Math.max(0, Math.min(1, (t - 0.35) / 0.9));
    return {
      position,
      target,
      fovDeg,
      activeKeyframeId: entryA.kf.id,
      focusTargetIdA: presetA.rackFromId,
      focusTargetIdB: entryA.kf.focusTargetId ?? presetA.subjectId,
      focusBlendAlpha: k * k * (3 - 2 * k),
      ...(rollDeg ? { rollDeg } : {}),
      ...(maskKind ? { mask: maskKind } : {}),
      ...(cutTransition ? { cutTransition } : {}),
    };
  }

  return {
    position,
    target,
    fovDeg,
    activeKeyframeId: entryA.kf.id,
    focusTargetIdA: entryA.kf.focusTargetId,
    focusTargetIdB: entryB.kf.focusTargetId,
    focusBlendAlpha: alpha,
    ...(rollDeg ? { rollDeg } : {}),
    ...(maskKind ? { mask: maskKind } : {}),
    ...(cutTransition ? { cutTransition } : {}),
  };
}
