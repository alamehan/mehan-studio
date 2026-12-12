import type { CameraKeyframe, SceneDocumentV1 } from "@mehan-studio/schema";
import * as THREE from "three";
import type { SolvedEntityPlacement, SolvedSceneLayout } from "../placement/SocketSolver.js";

/**
 * Camera Solver v2 ("fit"). A preset names the kind of shot; the distance comes from the
 * subject's real size and the real frame (vertical and horizontal field of view for any aspect),
 * and the camera steers around props, people and walls instead of ending up inside them.
 */

type PresetFraming = Extract<CameraKeyframe["framing"], { kind: "preset" }>;
type Shot = PresetFraming["shot"];

export const FIT_SOLVED_SHOTS: ReadonlySet<Shot> = new Set<Shot>([
  "establishing_wide",
  "medium_two_shot",
  "over_shoulder",
  "low_angle_close_up",
  "macro_prop",
  "top_down",
  "isometric_telephoto",
  "crane_reveal",
  "extreme_close_up",
  "bird_eye",
  "worm_eye",
  "profile_side",
  "wheel_height",
  "pov",
  "first_person",
  "aerial_flyover",
]);

const ASPECT: Record<SceneDocumentV1["canvasFormat"], number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

interface ShotProfile {
  /** Share of the frame (the tighter of height and width) the framed region fills. */
  fill: number;
  /** Camera elevation above the aim point, degrees (negative: looking up). */
  elevDeg: number;
  fovDeg: number;
  /** What part of a person is framed: whole body, upper body, head and shoulders. */
  actorCrop: "full" | "upper" | "head";
  /** Include neighbours within this many metres in the framed region (0: subject only). */
  contextM: number;
  /** Horizontal composition offset on wide frames, NDC (rule of thirds). */
  thirds: number;
}

const PROFILE: Record<Shot, ShotProfile> = {
  establishing_wide: { fill: 0.78, elevDeg: 15, fovDeg: 38, actorCrop: "full", contextM: 4.5, thirds: 0.16 },
  crane_reveal: { fill: 0.6, elevDeg: 9, fovDeg: 38, actorCrop: "full", contextM: 0, thirds: 0.12 },
  medium_two_shot: { fill: 0.74, elevDeg: 6, fovDeg: 34, actorCrop: "upper", contextM: 2.2, thirds: 0.14 },
  over_shoulder: { fill: 0.66, elevDeg: 8, fovDeg: 34, actorCrop: "upper", contextM: 0, thirds: 0.18 },
  low_angle_close_up: { fill: 0.6, elevDeg: -9, fovDeg: 32, actorCrop: "head", contextM: 0, thirds: 0.12 },
  macro_prop: { fill: 0.58, elevDeg: 20, fovDeg: 30, actorCrop: "head", contextM: 0, thirds: 0.1 },
  top_down: { fill: 0.78, elevDeg: 56, fovDeg: 34, actorCrop: "full", contextM: 1.6, thirds: 0 },
  isometric_telephoto: { fill: 0.72, elevDeg: 30, fovDeg: 20, actorCrop: "full", contextM: 2.8, thirds: 0.08 },
  follow_spline: { fill: 0.6, elevDeg: 10, fovDeg: 34, actorCrop: "full", contextM: 0, thirds: 0 },
  telephoto_chase: { fill: 0.6, elevDeg: 10, fovDeg: 23, actorCrop: "full", contextM: 0, thirds: 0 },
  valley_aerial: { fill: 0.6, elevDeg: 30, fovDeg: 34, actorCrop: "full", contextM: 0, thirds: 0 },
  // F8 shot recipes
  extreme_close_up: { fill: 0.88, elevDeg: 10, fovDeg: 24, actorCrop: "head", contextM: 0, thirds: 0.06 },
  bird_eye: { fill: 0.7, elevDeg: 80, fovDeg: 34, actorCrop: "full", contextM: 1.6, thirds: 0 },
  worm_eye: { fill: 0.6, elevDeg: -22, fovDeg: 42, actorCrop: "full", contextM: 0, thirds: 0.08 },
  profile_side: { fill: 0.62, elevDeg: 4, fovDeg: 32, actorCrop: "upper", contextM: 0, thirds: 0.14 },
  wheel_height: { fill: 0.55, elevDeg: 3, fovDeg: 34, actorCrop: "full", contextM: 0, thirds: 0.1 },
  pov: { fill: 0.6, elevDeg: 6, fovDeg: 22, actorCrop: "full", contextM: 0, thirds: 0 },
  first_person: { fill: 0.7, elevDeg: 35, fovDeg: 52, actorCrop: "full", contextM: 0, thirds: 0 },
  aerial_flyover: { fill: 0.7, elevDeg: 38, fovDeg: 34, actorCrop: "full", contextM: 6, thirds: 0.1 },
};

type ShotClass = "wide" | "medium" | "close";
function shotClass(shot: Shot): ShotClass {
  if (shot === "low_angle_close_up" || shot === "macro_prop" || shot === "extreme_close_up") return "close";
  if (shot === "medium_two_shot" || shot === "over_shoulder" || shot === "profile_side" || shot === "pov" || shot === "first_person") return "medium";
  return "wide";
}

/**
 * Moves that change the lens or the aim rather than the path: they ride on the planned (clear)
 * pose of the same shot held still (`truck` on a slow arc, which reads as a sideways track).
 */
const LENS_MOVES = new Set(["crash_zoom", "dolly_zoom", "tilt_up", "truck"]);
const heldFraming = new WeakMap<PresetFraming, PresetFraming>();
const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

function applyLensMove(framing: PresetFraming, pose: FitPose, s: number, vHalfOf: (fov: number) => number): FitPose {
  const position = pose.position.clone();
  const target = pose.target.clone();
  let fovDeg = pose.fovDeg;
  switch (framing.move) {
    case "crash_zoom": {
      // A fast zoom in over the first fifth of the shot, then held.
      const k = 1 - (1 - Math.max(0, Math.min(1, s / 0.2))) ** 3;
      fovDeg = fovDeg * (1 - 0.5 * k);
      break;
    }
    case "dolly_zoom": {
      // Vertigo: the camera dollies in while the lens widens, so the subject keeps its size and
      // the background stretches away behind it. The path is the known-clear sight line.
      const d0 = position.distanceTo(target);
      const d = d0 * (1 - 0.42 * smooth(s));
      position.copy(target).addScaledVector(pose.position.clone().sub(target).normalize(), d);
      fovDeg = Math.min(80, (2 * Math.atan(Math.tan(vHalfOf(fovDeg)) * (d0 / d)) * 180) / Math.PI);
      break;
    }
    case "tilt_up": {
      // Opens on the ground in front, tilts up to the subject.
      // Starts low enough that the subject rises into frame, never so low that it leaves it.
      const d = position.distanceTo(target);
      const drop = Math.max(0.3, d * Math.tan(vHalfOf(fovDeg)) * 0.55);
      target.y -= drop * (1 - smooth(s / 0.75));
      break;
    }
    default:
      break;
  }
  return { position, target, fovDeg };
}
const MIN_SUBJECT_SHARE: Record<ShotClass, number> = { wide: 0.12, medium: 0.3, close: 0.42 };

/**
 * Indoor walls split space: the lens must stay on the subject's side of every wall (a camera
 * above a low wall still looks into the room from outside it).
 */
/** Where a camera may stand inside a room (walls' inner faces; the open front lets it step back a little). */
export function roomInteriorBounds(walls: readonly THREE.Box3[]): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  if (walls.length === 0) return null;
  const u = new THREE.Box3();
  for (const w of walls) u.union(w);
  // A fourth wall (thin, spanning the room's width at its front) closes the room.
  const width = u.max.x - u.min.x;
  const closed = walls.some(
    (w) => w.max.x - w.min.x > width * 0.8 && w.max.z - w.min.z < 0.5 && Math.abs(w.max.z - u.max.z) < 0.05 && w.min.z > (u.min.z + u.max.z) / 2,
  );
  return { minX: u.min.x + 0.35, maxX: u.max.x - 0.35, minZ: u.min.z + 0.35, maxZ: closed ? u.max.z - 0.35 : u.max.z + 0.4 };
}

function crossesWall(subject: THREE.Vector3, cam: THREE.Vector3, walls: readonly THREE.Box3[]): boolean {
  for (const w of walls) {
    const s = w.getSize(new THREE.Vector3());
    const axis: "x" | "z" = s.x < s.z ? "x" : "z";
    const side = (p: THREE.Vector3) => (p[axis] < w.min[axis] ? -1 : p[axis] > w.max[axis] ? 1 : 0);
    const other: "x" | "z" = axis === "x" ? "z" : "x";
    const along = cam[other] >= w.min[other] - 1.5 && cam[other] <= w.max[other] + 1.5;
    if (along && side(cam) !== side(subject)) return true;
  }
  return false;
}

function regionOf(e: SolvedEntityPlacement, crop: ShotProfile["actorCrop"], offset?: THREE.Vector3): THREE.Box3 {
  const box = e.worldBox.clone();
  if (offset) box.translate(offset);
  if (e.kind === "actor" && crop !== "full") {
    const h = box.max.y - box.min.y;
    // Stylised characters carry big heads: a head-and-shoulders crop is the top ~45%.
    box.min.y = box.max.y - h * (crop === "head" ? 0.45 : 0.62);
    box.max.y += h * 0.04; // hair and headroom
  }
  return box;
}

/** Things the camera must not sit in or look through for this subject. */
function obstaclesFor(layout: SolvedSceneLayout, subject: SolvedEntityPlacement | undefined, region: THREE.Box3): THREE.Box3[] {
  const out: THREE.Box3[] = [];
  for (const e of layout.entities.values()) {
    if (e.visible === false || !subject) continue;
    if (e.id === subject.id) continue;
    if (e.id === subject.carrierId) continue; // the table a cup stands on
    if (e.carrierId === subject.id) continue; // what the subject carries or holds
    if (e.mode === "hold") continue;
    void region;
    out.push(e.worldBox.clone().expandByScalar(0.08));
  }
  return out;
}

function segmentBlocked(from: THREE.Vector3, to: THREE.Vector3, boxes: readonly THREE.Box3[], skipNear: number): number | null {
  const dir = to.clone().sub(from);
  const len = dir.length();
  if (len < 1e-4) return null;
  dir.divideScalar(len);
  const ray = new THREE.Ray(from, dir);
  const hit = new THREE.Vector3();
  let nearest: number | null = null;
  for (const b of boxes) {
    if (b.containsPoint(from)) continue;
    if (ray.intersectBox(b, hit)) {
      const d = from.distanceTo(hit);
      if (d > skipNear && d < len && (nearest === null || d < nearest)) nearest = d;
    }
  }
  return nearest;
}

export interface FitPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fovDeg: number;
}

/**
 * Screen speed a camera move aims for, in % of the frame's short side per second. The reference
 * films move their camera continuously at 9.7-14.4 (Film QA `medianMotion`); 11 sits mid-band.
 */
export const MOVE_TARGET_SCREEN_PCT_PER_SEC = 11;

interface MovePlan {
  sweepDeg: number;
  flip: 1 | -1;
  amp: number;
}
/** Chosen move plans, per layout and keyframe framing (the pose search runs once per shot). */
const movePlanCache = new WeakMap<SolvedSceneLayout, WeakMap<object, Map<string, MovePlan | null>>>();

export function solveFitPose(
  framing: PresetFraming,
  layout: SolvedSceneLayout,
  canvasFormat: SceneDocumentV1["canvasFormat"],
  options: {
    dynamicEntityPositions?: ReadonlyMap<string, THREE.Vector3>;
    shotProgress01?: number;
    /** Linear progress through the shot, for the continuous move (default: `shotProgress01`). */
    moveProgress01?: number;
    /** Length of the shot in seconds, so the move keeps the same screen speed in any shot. */
    shotDurationSec?: number;
    wallBoxes?: readonly THREE.Box3[];
    /** Trees, bushes and rocks: obstacles that do not make the place indoor. */
    sceneryBoxes?: readonly THREE.Box3[];
    /** Internal: score one move plan at one point of the shot (crane plans). */
    probe?: { plan: MovePlan; s: number };
    /**
     * The layouts at the shot's start, middle and end. The shot's move is planned once against
     * all three (planning on each frame's layout re-picks the move whenever someone walks, and
     * the camera jumps between plans).
     */
    planLayouts?: readonly [SolvedSceneLayout, SolvedSceneLayout, SolvedSceneLayout];
  } = {},
): FitPose & { probeTier?: number } {
  if (framing.move && LENS_MOVES.has(framing.move) && !options.probe) {
    let held = heldFraming.get(framing);
    if (!held) {
      held =
        framing.move === "truck"
          ? { ...framing, move: "arc", moveSpeed: Math.min(0.6, framing.moveSpeed ?? 1) }
          : { ...framing, move: undefined };
      heldFraming.set(framing, held);
    }
    const base = solveFitPose(held, layout, canvasFormat, options);
    const s = Math.max(0, Math.min(1, options.moveProgress01 ?? options.shotProgress01 ?? 0));
    return applyLensMove(framing, base, s, (fov) => (fov * Math.PI) / 360);
  }
  const aspect = ASPECT[canvasFormat];
  const prof = PROFILE[framing.shot];
  const subject = layout.entities.get(framing.subjectId);
  const dyn = options.dynamicEntityPositions?.get(framing.subjectId);
  const offset = subject && dyn ? dyn.clone().sub(new THREE.Vector3(...subject.position)) : undefined;
  const u = Math.max(0, Math.min(1, options.shotProgress01 ?? 0));
  // A crane in a short shot rises less far: its reach scales with the shot's length (full by 3 s),
  // so the lens never races away from the subject in the last beat of a quick cut.
  const craneU = u * Math.min(1, Math.max(0.5, options.shotDurationSec ?? 3) / 3);

  // Framed region: the subject (cropped for people), plus close context for wider shots.
  const region = subject ? regionOf(subject, prof.actorCrop, offset) : new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 1.6, 0.3));
  const subjectCentre = region.getCenter(new THREE.Vector3());
  const subjectH = region.max.y - region.min.y;
  const subjectSize = region.getSize(new THREE.Vector3());
  // Portrait frames are narrow: neighbours are only pulled in from half as far.
  let contextM = prof.contextM * (aspect < 1 ? 0.5 : 1);
  const indoor = (options.wallBoxes?.length ?? 0) > 0;
  // Indoors the crane only rises to a gentle high angle: a room seen from above its walls reads empty.
  if (framing.shot === "crane_reveal") contextM = (indoor ? 2.5 : 5) * craneU * (aspect < 1 ? 0.5 : 1);
  if (contextM > 0 && subject) {
    for (const e of layout.entities.values()) {
      if (e.visible === false || e.id === subject.id) continue;
      const c = e.worldBox.getCenter(new THREE.Vector3());
      const d = Math.hypot(c.x - subjectCentre.x, c.z - subjectCentre.z);
      if (d > contextM) continue;
      // Wide context keeps people whole; tall scenery is framed only from the ground up to 2.6 m.
      const b = regionOf(e, framing.shot === "medium_two_shot" ? "upper" : "full");
      b.max.y = Math.min(b.max.y, Math.max(region.max.y, 2.6));
      // A rising crane takes its neighbours in gradually (over 1.5 m of reach, twice that in a
      // narrow portrait frame, where each metre of width costs several metres of distance).
      const w = framing.shot === "crane_reveal" ? Math.min(1, (contextM - d) / (aspect < 1 ? 3 : 1.5)) : 1;
      const grown = region.clone().union(b);
      region.min.lerp(grown.min, w);
      region.max.lerp(grown.max, w);
    }
  }
  const size = region.getSize(new THREE.Vector3());
  const target = region.getCenter(new THREE.Vector3());

  const fovDeg = framing.fovDeg !== 38 ? framing.fovDeg : prof.fovDeg;
  const vHalf = (fovDeg * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  // The crane rises to reveal the world, but outdoors it stops while the horizon is still near the
  // top of the frame: past that a high angle shows only ground or water, with nothing to read.
  // (A camera pitched down by e degrees sees the horizon e degrees above frame centre, so e below
  // half the vertical field of view keeps a band of horizon and sky inside the frame.)
  const craneTop = indoor
    ? prof.elevDeg + 13
    : Math.max(prof.elevDeg + 8, Math.min(prof.elevDeg + 30, fovDeg / 2 - 3));
  let elevDeg = framing.shot === "crane_reveal" ? prof.elevDeg + (craneTop - prof.elevDeg) * craneU : prof.elevDeg;
  // A thing resting on a table is seen from above its surface: from below the table top a
  // low angle shows only the underside of the object and the edge of the table.
  if (subject?.carrierId) elevDeg = Math.max(elevDeg, 12);
  const elev = (elevDeg * Math.PI) / 180;

  // Through someone's eyes: the lens sits just in front of the onlooker's face (outside their
  // body), looking at the subject. `pov` is a long lens on a far thing (binoculars, a keyhole);
  // `first_person` a wide lens looking down at the thing in front of them.
  if ((framing.shot === "pov" || framing.shot === "first_person") && framing.fromId && subject) {
    const from = layout.entities.get(framing.fromId);
    if (from && from.visible !== false && from.id !== subject.id) {
      const fb = from.worldBox;
      const h = fb.max.y - fb.min.y;
      const eye = new THREE.Vector3((fb.min.x + fb.max.x) / 2, fb.max.y - h * (from.kind === "actor" ? 0.1 : 0.3), (fb.min.z + fb.max.z) / 2);
      const look = subjectCentre.clone();
      const dir = look.clone().sub(eye).setY(0);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      const body = fb.clone().expandByScalar(0.08);
      const position = eye.clone();
      for (let i = 0; i < 40 && body.containsPoint(position); i += 1) position.addScaledVector(dir, 0.05);
      if (framing.shot === "first_person") position.y -= 0.06;
      const d = Math.max(0.3, position.distanceTo(look));
      // Fit the subject both ways: its height in the vertical field, its width in the horizontal
      // one (narrow in a portrait frame), at the shot's fill.
      const across = Math.max(size.x, size.z);
      const vFit = 2 * Math.atan(size.y / prof.fill / (2 * d));
      const hFit = 2 * Math.atan(across / prof.fill / (2 * d));
      const fitFov = (Math.max(vFit, 2 * Math.atan(Math.tan(hFit / 2) / aspect)) * 180) / Math.PI;
      const maxFov = framing.shot === "pov" ? 70 : 80;
      if (fitFov > maxFov) {
        // Too close to take in whole: step back over the onlooker's shoulder until it fits.
        const need = fitFov / maxFov;
        const back = look.clone().sub(position).normalize();
        position.copy(look).addScaledVector(back, -d * need * 1.05);
        position.y = Math.max(position.y, fb.max.y + 0.2);
      }
      const d2 = Math.max(0.3, position.distanceTo(look));
      const fov2 = (Math.max(2 * Math.atan(size.y / prof.fill / (2 * d2)), 2 * Math.atan(Math.tan(Math.atan(across / prof.fill / (2 * d2))) / aspect)) * 180) / Math.PI;
      const lens = framing.shot === "pov" ? Math.max(8, Math.min(maxFov, fov2)) : Math.max(44, Math.min(maxFov, fov2));
      return { position, target: look, fovDeg: framing.fovDeg !== 38 ? framing.fovDeg : lens };
    }
  }

  const baseYaw = subject
    ? ((subject.rotationDeg[1] + (subject.kind === "prop" ? (subject.frontYawOffsetDeg ?? 0) : 0)) * Math.PI) / 180
    : 0;
  const fill = framing.shot === "crane_reveal" ? prof.fill / (1 + (indoor ? 0.6 : 1.4) * craneU) : prof.fill;

  // Distance that would frame the whole region (subject plus context), before the subject-share cap.
  const regionDistance = (yaw: number): number => {
    const sx = Math.abs(Math.cos(yaw)) * size.x + Math.abs(Math.sin(yaw)) * size.z;
    const depth = Math.abs(Math.sin(yaw)) * size.x + Math.abs(Math.cos(yaw)) * size.z;
    const apparentH = size.y * Math.cos(elev) + depth * Math.abs(Math.sin(elev));
    return Math.max(apparentH / (2 * Math.tan(vHalf) * fill), sx / (2 * Math.tan(hHalf) * fill)) + depth * 0.5;
  };
  const fitDistance = (yaw: number): number => {
    // Apparent extent of the region seen from this direction.
    const sx = Math.abs(Math.cos(yaw)) * size.x + Math.abs(Math.sin(yaw)) * size.z;
    const depth = Math.abs(Math.sin(yaw)) * size.x + Math.abs(Math.cos(yaw)) * size.z;
    const apparentH = size.y * Math.cos(elev) + depth * Math.abs(Math.sin(elev));
    const dH = apparentH / (2 * Math.tan(vHalf) * fill);
    const dW = sx / (2 * Math.tan(hHalf) * fill);
    // Context never shrinks the subject below its share of the frame for this kind of shot, as
    // seen from this camera: a flat thing (a puddle, a bowl) is as tall in frame as its depth
    // looks from above, not as its few centimetres of height.
    const subjectDepth = Math.abs(Math.sin(yaw)) * subjectSize.x + Math.abs(Math.cos(yaw)) * subjectSize.z;
    const subjectApparentH = subjectH * Math.cos(elev) + subjectDepth * Math.abs(Math.sin(elev));
    const maxD = subjectApparentH / (2 * Math.tan(vHalf) * MIN_SUBJECT_SHARE[shotClass(framing.shot)]);
    return Math.min(Math.max(dH, dW) + depth * 0.5, Math.max(maxD, 0.3));
  };

  const minDist = Math.max(0.32, Math.max(size.x, size.z) * 0.5 + 0.22);
  const poseAt = (yaw: number, distScale = 1): { position: THREE.Vector3; aim: THREE.Vector3; dist: number } => {
    const dist = Math.max(minDist, fitDistance(yaw) * distScale);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
    // When the subject-share cap holds the lens closer than the context needs, the context no
    // longer fits: aim toward the subject in the same proportion, so the subject stays in frame
    // (a bowl on a table is not lost above the frame while the lens aims at the table's middle).
    const keep = Math.min(1, fitDistance(yaw) / Math.max(1e-3, regionDistance(yaw)));
    const aim = subjectCentre.clone().lerp(target, keep);
    // Rule of thirds on wide frames: put the subject off centre, toward the orbit side.
    if (prof.thirds > 0 && aspect > 1.05) {
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const side = framing.orbitDeg >= 0 ? 1 : -1;
      aim.addScaledVector(right, side * prof.thirds * Math.tan(hHalf) * dist);
    }
    const position = aim.clone().addScaledVector(dir, dist);
    if (framing.shot === "wheel_height") {
      // Down at the wheels: the lens rides a hand's height above the ground, aimed low.
      position.y = Math.max(0.22, Math.min(0.42, region.min.y + 0.3));
      aim.y = Math.min(aim.y, region.min.y + Math.min(0.6, (region.max.y - region.min.y) * 0.35));
      return { position, aim, dist };
    }
    if (position.y < 0.24) position.y = 0.24;
    return { position, aim, dist };
  };

  // Scenery near the action only (a tree 60 m away cannot hold a lens or block a close shot).
  const scenery = (options.sceneryBoxes ?? []).filter((b) => b.distanceToPoint(subjectCentre) < 32);
  const entityObstacles = [...obstaclesFor(layout, subject, region), ...scenery];
  const obstacles = [...entityObstacles, ...(options.wallBoxes ?? [])];
  // The subject must be seen: test the line from the subject (not the wider region) to the lens.
  const sightFrom = subjectCentre;
  const sightBoxes = obstacles.filter((b) => !b.containsPoint(sightFrom));
  const walls = options.wallBoxes ?? [];
  const room = roomInteriorBounds(walls);
  // Past the room's walls the lens sees the void outside the set.
  const inRoom = (q: THREE.Vector3): boolean =>
    !room || (q.x > room.minX && q.x < room.maxX && q.z > room.minZ && q.z < room.maxZ);
  const clear = (p: { position: THREE.Vector3 }): boolean =>
    inRoom(p.position) &&
    !obstacles.some((b) => b.containsPoint(p.position)) &&
    !crossesWall(sightFrom, p.position, walls) &&
    segmentBlocked(sightFrom, p.position, sightBoxes, 0.05) === null;

  // Composition: other people are either whole in frame or out of it, never sliced by an edge.
  const people = subject
    ? [...layout.entities.values()].filter((e) => e.kind === "actor" && e.visible !== false && e.id !== subject.id)
    : [];
  const probe = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 1000);
  const corner = new THREE.Vector3();
  const slicesSomeone = (p: { position: THREE.Vector3; aim: THREE.Vector3 }): boolean => {
    if (people.length === 0) return false;
    probe.position.copy(p.position);
    probe.lookAt(p.aim);
    probe.updateMatrixWorld();
    for (const e of people) {
      const b = e.worldBox;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let behind = false;
      for (let i = 0; i < 8; i += 1) {
        corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(probe);
        if (corner.z > 1) behind = true;
        x0 = Math.min(x0, corner.x);
        x1 = Math.max(x1, corner.x);
        y0 = Math.min(y0, corner.y);
        y1 = Math.max(y1, corner.y);
      }
      if (behind) continue;
      const area = Math.max(1e-6, (x1 - x0) * (y1 - y0));
      const inside = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) * Math.max(0, Math.min(1, y1) - Math.max(-1, y0));
      const frac = inside / area;
      if (frac > 0.08 && frac < 0.8) return true;
    }
    return false;
  };

  // Foreground intrusion: something between lens and subject covering a large part of the frame
  // (a lamp shade, a shelf edge) even though the subject itself is still in sight.
  const subjectDist = (p: { position: THREE.Vector3 }) => p.position.distanceTo(subjectCentre);
  const intrudes = (p: { position: THREE.Vector3; aim: THREE.Vector3 }): boolean => {
    probe.position.copy(p.position);
    probe.lookAt(p.aim);
    probe.updateMatrixWorld();
    const dSubject = subjectDist(p);
    for (const b of entityObstacles) {
      if (b.distanceToPoint(p.position) > dSubject * 0.85) continue;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let anyFront = false;
      for (let i = 0; i < 8; i += 1) {
        corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(probe);
        if (corner.z > 1) continue;
        anyFront = true;
        x0 = Math.min(x0, corner.x);
        x1 = Math.max(x1, corner.x);
        y0 = Math.min(y0, corner.y);
        y1 = Math.max(y1, corner.y);
      }
      if (!anyFront) continue;
      const covered = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) * Math.max(0, Math.min(1, y1) - Math.max(-1, y0));
      if (covered / 4 > 0.1) return true;
    }
    return false;
  };

  const yaw0 = baseYaw + (framing.orbitDeg * Math.PI) / 180;
  const sweep = [0, 18, -18, 36, -36, 56, -56, 80, -80, 110, -110];
  const orbitSign = framing.orbitDeg >= 0 ? 1 : -1;

  // Continuous move. The arc speed comes from the screen speed the reference films have: a camera
  // circling its subject at w deg/s sweeps the background at about w * k, where k is the share of
  // the background's parallax (a near room wall moves less than a far horizon), measured against
  // the lens's short-side field of view. So 9:16 (narrow short side) arcs slower than 16:9.
  const move = framing.move;
  const lin = Math.max(0, Math.min(1, options.moveProgress01 ?? u));
  let arcTotalRad = 0;
  let distFrom = 1;
  let distTo = 1;
  if (move) {
    const parallax = indoor ? 0.6 : 0.85;
    // Measured on rendered films (Film QA): the framed subject holds still and flat sky or walls
    // carry no measurable motion, so the frame-wide median reaches about 0.65 of the background
    // speed. Portrait frames measured the same against the vertical lens angle as landscape.
    const MEASURED_SHARE = 0.65;
    const degPerSec =
      ((MOVE_TARGET_SCREEN_PCT_PER_SEC / 100) * fovDeg * (framing.moveSpeed ?? 1)) / (parallax * MEASURED_SHARE);
    const dur = Math.max(0.5, options.shotDurationSec ?? 3);
    const share = move === "arc" ? 1 : 0.55;
    const craneShare = framing.shot === "crane_reveal" ? 0.5 : 1;
    arcTotalRad = (Math.min(64, degPerSec * dur) * share * craneShare * Math.PI) / 180;
    if (move === "push_in") [distFrom, distTo] = [1.12, 0.86];
    if (move === "pull_out") [distFrom, distTo] = [0.86, 1.12];
  }
  // Arc toward the subject's front: the subject turns to face the lens as the shot plays.
  const arcSign = framing.orbitDeg > 0 ? -1 : 1;
  const poseFor = (plan: MovePlan, s: number) =>
    poseAt(
      yaw0 + ((plan.sweepDeg * Math.PI) / 180) * orbitSign + plan.flip * arcSign * plan.amp * arcTotalRad * (s - 0.5),
      1 + (distFrom + (distTo - distFrom) * s - 1) * plan.amp,
    );

  // The whole move must be clean, not just this frame: plan it once per shot from its start,
  // middle and end, shrinking or reversing the move when the path would hit something.
  const tiers: Array<(p: { position: THREE.Vector3; aim: THREE.Vector3 }) => boolean> = [
    (p) => clear(p) && !slicesSomeone(p) && !intrudes(p),
    (p) => clear(p) && !intrudes(p),
    (p) => clear(p) && !slicesSomeone(p),
    (p) => clear(p),
  ];
  if (options.probe) {
    const p = poseFor(options.probe.plan, options.probe.s);
    const tier = tiers.findIndex((ok) => ok(p));
    return { position: p.position, target: p.aim, fovDeg, probeTier: tier < 0 ? 99 : tier };
  }
  // A plan is made once per shot and must be clean for the whole shot: scored at the shot's
  // start, middle and end, each on the layout of that moment when the caller gives them (people
  // walk in, cranes rise). Re-planning per frame would jump between plans mid-shot.
  const shotLayouts = options.planLayouts;
  const chooseShotPlan = (): MovePlan | null => {
    const amps = move ? [1, 0.6, 0.35, 0] : [0];
    const tierAt = new Map<string, number>();
    const worst = (plan: MovePlan): number => {
      const k = `${plan.sweepDeg}|${plan.flip}|${plan.amp}`;
      const hit = tierAt.get(k);
      if (hit !== undefined) return hit;
      let w = 0;
      [0, 0.5, 1].forEach((sp, i) => {
        if (w > 3) return;
        const r = solveFitPose(framing, shotLayouts ? shotLayouts[i]! : layout, canvasFormat, {
          ...options,
          ...(shotLayouts ? { dynamicEntityPositions: undefined } : {}),
          planLayouts: undefined,
          shotProgress01: sp,
          moveProgress01: sp,
          probe: { plan, s: sp },
        });
        w = Math.max(w, r.probeTier ?? 99);
      });
      tierAt.set(k, w);
      return w;
    };
    for (let t = 0; t < tiers.length; t += 1) {
      for (const amp of amps) {
        for (const flip of amp > 0 ? ([1, -1] as const) : ([1] as const)) {
          for (const sweepDeg of sweep) {
            const plan = { sweepDeg, flip, amp };
            if (worst(plan) <= t) return plan;
          }
        }
      }
    }
    return null;
  };
  const choosePlan = (): MovePlan | null => {
    const amps = move ? [1, 0.6, 0.35, 0] : [0];
    const samples = move ? [0, 0.5, 1] : [0.5];
    for (const ok of tiers) {
      for (const amp of amps) {
        for (const flip of amp > 0 ? ([1, -1] as const) : ([1] as const)) {
          for (const sweepDeg of sweep) {
            const plan = { sweepDeg, flip, amp };
            if (samples.every((s) => ok(poseFor(plan, s)))) return plan;
          }
        }
      }
    }
    return null;
  };
  let plan: MovePlan | null;
  const crane = framing.shot === "crane_reveal";
  {
    const cacheLayout = shotLayouts ? shotLayouts[1]! : layout;
    let byFraming = movePlanCache.get(cacheLayout);
    if (!byFraming) movePlanCache.set(cacheLayout, (byFraming = new WeakMap()));
    let byKey = byFraming.get(framing);
    if (!byKey) byFraming.set(framing, (byKey = new Map()));
    const q = (v: number) => Math.round(v * 50);
    const key = `${canvasFormat}|${options.wallBoxes?.length ?? 0}|${options.sceneryBoxes?.length ?? 0}|${(options.shotDurationSec ?? 3).toFixed(2)}|${!shotLayouts && offset ? `${q(offset.x)},${q(offset.y)},${q(offset.z)}` : ""}`;
    if (byKey.has(key)) plan = byKey.get(key)!;
    else {
      plan = crane || shotLayouts ? chooseShotPlan() : choosePlan();
      if (byKey.size > 256) byKey.clear();
      byKey.set(key, plan);
    }
  }
  if (plan) {
    const clean = poseFor(plan, lin);
    if (move && plan.amp === 0) {
      // No room for the planned move: still drift 10 % along the sight line (known clear).
      const k = move === "pull_out" ? 0.9 + 0.1 * lin : 1 - 0.1 * lin;
      return { position: sightFrom.clone().lerp(clean.position, k), target: clean.aim, fovDeg };
    }
    return { position: clean.position, target: clean.aim, fovDeg };
  }
  // Nothing clear at the fitted distance (a wide shot in a small room): move in along the
  // direction, as far as the room and the sight line allow, widening the lens.
  const roomLimited = (yaw: number) => {
    const p = poseAt(yaw);
    let hitD = segmentBlocked(sightFrom, p.position, sightBoxes, 0.05);
    if (!inRoom(p.position)) {
      // Step back from the subject only as far as the room allows.
      const dirOut = p.position.clone().sub(sightFrom).normalize();
      const full = p.position.distanceTo(sightFrom);
      let inside = 0;
      for (let t = 0.05; t <= full; t += 0.05) {
        if (!inRoom(sightFrom.clone().addScaledVector(dirOut, t))) break;
        inside = t;
      }
      hitD = hitD === null ? inside + 0.15 : Math.min(hitD, inside + 0.15);
    }
    if (hitD !== null && hitD > minDist) {
      const dir = p.position.clone().sub(sightFrom).normalize();
      const pulled = sightFrom.clone().addScaledVector(dir, hitD - 0.15);
      const widened = Math.min(60, (2 * Math.atan(Math.tan(vHalf) * (p.dist / Math.max(0.3, hitD - 0.15))) * 180) / Math.PI);
      return { position: pulled, aim: p.aim, fov: widened, ok: true };
    }
    return { position: p.position, aim: p.aim, fov: fovDeg, ok: hitD === null };
  };
  if (move) {
    // Keep the shot moving inside the room: the arc runs on the room-limited distance, plus a
    // short dolly toward the subject along a sight line already known to be clear. The lens is
    // held at the widest of the path so the subject fits the whole way.
    for (const amp of [1, 0.6, 0.35]) {
      const at = (s: number) => roomLimited(yaw0 + arcSign * amp * arcTotalRad * (s - 0.5));
      const path = [at(0), at(0.5), at(1)];
      if (!path.every((e) => e.ok)) continue;
      const cur = at(lin);
      const k = move === "pull_out" ? 0.85 + 0.15 * lin : 1 - 0.15 * lin;
      return {
        position: sightFrom.clone().lerp(cur.position, k),
        target: cur.aim,
        fovDeg: Math.max(...path.map((e) => e.fov)),
      };
    }
  }
  const still = roomLimited(yaw0);
  return { position: still.position, target: still.aim, fovDeg: still.fov };
}
