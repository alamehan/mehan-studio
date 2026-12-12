import {
  evaluateCameraAt,
  getActSceneryBoxes,
  getActWallBoxes,
  roomInteriorBounds,
  type SolvedEntityPlacement,
  type SolvedSceneLayout,
  solveActPlacements,
} from "@mehan-studio/engine";
import {
  type EpisodeWordMap,
  resolveActiveSceneActAtTime,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import * as THREE from "three";

/**
 * Framing gate (geometric). Pixel statistics cannot tell a blank wall from a camera inside a
 * wall, so framing is judged from the solved 3D layout and the solved camera, exactly as the
 * engine evaluates them: is the subject on screen and big enough for its shot, is the camera
 * outside every object, and can it see the subject? Runs in Node in milliseconds.
 */

export type FramingIssueCode =
  | "SUBJECT_OFFSCREEN"
  | "SUBJECT_TOO_SMALL"
  | "CAMERA_INSIDE_GEOMETRY"
  | "LINE_OF_SIGHT_BLOCKED"
  | "FOCUS_NOT_IN_FRAME"
  | "MONOTONOUS_SHOTS"
  | "INTENT_PROP_MISSING"
  | "STATIC_CAMERA"
  | "CENTRED_FRAMING"
  | "EDGE_CUT_PERSON"
  | "FOREGROUND_OCCLUDER";

export interface FramingIssue {
  severity: "fail" | "warn";
  code: FramingIssueCode;
  beatId?: string;
  timeSec?: number;
  message: string;
}

export interface FramingSample {
  beatId: string;
  timeSec: number;
  shot: string;
  subjectId: string | null;
  /** Fraction of the subject's projected box that lies on screen (0..1). */
  visible01: number;
  /** Subject's on-screen height as a fraction of frame height. */
  height01: number;
  centerNdc: [number, number];
}

export interface FramingReport {
  ok: boolean;
  aspect: SceneDocumentV1["canvasFormat"];
  samples: FramingSample[];
  issues: FramingIssue[];
  metrics: {
    beats: number;
    shots: number;
    /** Beats whose start brings a new framing (cut or new move). */
    beatsWithOwnShot01: number;
    maxSameShotRun: number;
    distinctShotKinds: number;
    /** Beats where the camera visibly moves during the beat. */
    movingBeats01: number;
    /** Mid-beat samples with the subject dead centre horizontally. */
    centred01: number;
    failCount: number;
    warnCount: number;
  };
}

export interface FramingGateOptions {
  wordMap?: EpisodeWordMap;
  /** Optional per-beat focus (entity id or "place") the shot is expected to show. */
  focusByBeat?: Readonly<Record<string, string>>;
  /** Entity ids the film must contain (the intent's cast and hero/support props). */
  requiredEntityIds?: readonly string[];
  /** Only sample these beats (the Director re-checks one shot at a time). */
  beatIds?: ReadonlySet<string>;
  /** Sample only this stretch of each beat, by word index (one shot of a beat cut into several). */
  wordWindow?: { fromWord: number; toWord?: number };
}

const ASPECT: Record<SceneDocumentV1["canvasFormat"], number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

type ShotClass = "wide" | "medium" | "close";
const SHOT_CLASS: Record<string, ShotClass> = {
  establishing_wide: "wide",
  valley_aerial: "wide",
  isometric_telephoto: "wide",
  crane_reveal: "wide",
  telephoto_chase: "wide",
  follow_spline: "wide",
  top_down: "wide",
  medium_two_shot: "medium",
  over_shoulder: "medium",
  low_angle_close_up: "close",
  macro_prop: "close",
  extreme_close_up: "close",
  bird_eye: "wide",
  worm_eye: "wide",
  profile_side: "medium",
  wheel_height: "wide",
  pov: "medium",
  first_person: "medium",
  aerial_flyover: "wide",
  manual: "medium",
};
/** Minimum on-screen subject height per shot class (fraction of frame height). */
const MIN_HEIGHT: Record<ShotClass, number> = { wide: 0.07, medium: 0.18, close: 0.22 };

/** Speech-paced word map (≈2.8 words/s) for scenes without recorded audio. */
export function buildPacedWordMap(scene: SceneDocumentV1, secPerWord = 0.36): EpisodeWordMap {
  let cursor = 0;
  const beats = scene.beats.map((b) => {
    const tokens = b.rawScript.trim().split(/\s+/).filter(Boolean);
    const dur = Math.max(1.4, tokens.length * secPerWord + 0.3);
    const startSec = cursor;
    cursor += dur + 0.2;
    return {
      beatId: b.id,
      speaker: b.speaker,
      startSec,
      endSec: startSec + dur,
      words: tokens.map((w, idx) => ({
        index: idx,
        display: w,
        spoken: w,
        spokenWordCount: 1,
        startSec: startSec + idx * secPerWord,
        endSec: startSec + (idx + 1) * secPerWord,
      })),
    };
  });
  return { schemaVersion: 1, episodeSlug: scene.episodeSlug, totalDurationSec: Math.max(cursor + 0.05, 2), beats };
}

function segmentHitsBox(p0: THREE.Vector3, p1: THREE.Vector3, box: THREE.Box3): boolean {
  const dir = p1.clone().sub(p0);
  const len = dir.length();
  if (len < 1e-4) return false;
  dir.divideScalar(len);
  const hit = new THREE.Vector3();
  if (!new THREE.Ray(p0, dir).intersectBox(box, hit)) return false;
  const d = p0.distanceTo(hit);
  return d > 0.05 && d < len - 0.05;
}

/** Projected screen rect of a box: visible fraction, height fraction, centre. */
function projectBox(box: THREE.Box3, cam: THREE.PerspectiveCamera): { visible01: number; height01: number; center: [number, number] } {
  const pts: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const camSpace = pts.map((p) => p.clone().applyMatrix4(cam.matrixWorldInverse));
  if (camSpace.every((p) => p.z > -cam.near)) return { visible01: 0, height01: 0, center: [9, 9] };
  // Clamp points behind the camera onto the near plane so the rect stays meaningful.
  const ndc = camSpace.map((p) => {
    const q = p.clone();
    if (q.z > -cam.near) q.z = -cam.near;
    return q.applyMatrix4(cam.projectionMatrix);
  });
  const minX = Math.min(...ndc.map((p) => p.x));
  const maxX = Math.max(...ndc.map((p) => p.x));
  const minY = Math.min(...ndc.map((p) => p.y));
  const maxY = Math.max(...ndc.map((p) => p.y));
  const area = Math.max(1e-6, (maxX - minX) * (maxY - minY));
  const ix = Math.max(0, Math.min(1, maxX) - Math.max(-1, minX));
  const iy = Math.max(0, Math.min(1, maxY) - Math.max(-1, minY));
  return { visible01: Math.min(1, (ix * iy) / area), height01: (maxY - minY) / 2, center: [(minX + maxX) / 2, (minY + maxY) / 2] };
}

/** Share of the frame a box covers (0..1), clipped to the screen. */
function frameCoverage01(box: THREE.Box3, cam: THREE.PerspectiveCamera): number {
  const pts: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const camSpace = pts.map((p) => p.clone().applyMatrix4(cam.matrixWorldInverse));
  if (camSpace.every((p) => p.z > -cam.near)) return 0;
  const ndc = camSpace.map((p) => {
    const q = p.clone();
    if (q.z > -cam.near) q.z = -cam.near;
    return q.applyMatrix4(cam.projectionMatrix);
  });
  const ix = Math.max(0, Math.min(1, Math.max(...ndc.map((p) => p.x))) - Math.max(-1, Math.min(...ndc.map((p) => p.x))));
  const iy = Math.max(0, Math.min(1, Math.max(...ndc.map((p) => p.y))) - Math.max(-1, Math.min(...ndc.map((p) => p.y))));
  return (ix * iy) / 4;
}

function isRelated(a: SolvedEntityPlacement, b: SolvedEntityPlacement): boolean {
  return a.carrierId === b.id || b.carrierId === a.id || a.mode === "hold" || b.mode === "hold";
}

interface TimedKeyframe {
  kf: SceneDocumentV1["cameraTrack"][number];
  sec: number;
}

function activeKeyframe(timed: readonly TimedKeyframe[], t: number): TimedKeyframe {
  let a = timed[0]!;
  for (const k of timed) if (k.sec <= t + 1e-6) a = k;
  return a;
}

function shotKey(k: TimedKeyframe): string {
  const f = k.kf.framing;
  return f.kind === "preset" ? `${f.shot}:${f.subjectId}` : "manual";
}

/** Pick the entity the camera is looking at when the keyframe is manual. */
function subjectFromView(layout: SolvedSceneLayout, pos: THREE.Vector3, target: THREE.Vector3): string | null {
  const dir = target.clone().sub(pos).normalize();
  let best: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const [id, e] of layout.entities) {
    if (e.visible === false) continue;
    const c = e.worldBox.getCenter(new THREE.Vector3());
    const along = c.clone().sub(pos).dot(dir);
    if (along <= 0) continue;
    const off = c.clone().sub(pos).sub(dir.clone().multiplyScalar(along)).length();
    if (off / along < bestScore) {
      bestScore = off / along;
      best = id;
    }
  }
  return best;
}

export function evaluateFraming(scene: SceneDocumentV1, opts: FramingGateOptions = {}): FramingReport {
  const wordMap = opts.wordMap ?? buildPacedWordMap(scene);
  const aspect = ASPECT[scene.canvasFormat];
  const cam = new THREE.PerspectiveCamera(34, aspect, 0.16, 700);
  const timed = scene.cameraTrack
    .map((kf) => ({ kf, sec: resolveTimeAnchor(kf.at, wordMap).sec }))
    .sort((a, b) => a.sec - b.sec);
  const samples: FramingSample[] = [];
  const issues: FramingIssue[] = [];
  const add = (i: FramingIssue) => issues.push(i);

  // A thing that falls in later is not on screen before its fall (the engine hides it in its act).
  const fallsIn = scene.beats.flatMap((b) =>
    (b.propActions ?? [])
      .filter((a) => a.motion === "fall" && a.propId)
      .map((a) => {
        const sec = resolveTimeAnchor(a.at, wordMap).sec;
        return { propId: a.propId!, sec, actId: resolveActiveSceneActAtTime(scene, wordMap, sec).activeAct.id };
      }),
  );
  const hiddenUntilFall = (id: string, t: number, actId: string) => fallsIn.some((f) => f.propId === id && f.actId === actId && t < f.sec);
  const beatShotKeys: string[] = [];
  let movingBeats = 0;
  let centred = 0;
  let midSamples = 0;
  const beatPoses: { beat: (typeof wordMap.beats)[number]; poses: THREE.Vector3[] }[] = [];
  let beatsWithOwnShot = 0;

  for (const beat of wordMap.beats) {
    if (opts.beatIds && !opts.beatIds.has(beat.beatId)) continue;
    const win = opts.wordWindow;
    const wordSec = (w: number | undefined, fallback: number) => (w === undefined ? fallback : (beat.words[Math.min(w, beat.words.length - 1)]?.startSec ?? fallback));
    const t0 = win ? wordSec(win.fromWord, beat.startSec) : beat.startSec;
    const t1 = win && win.toWord !== undefined && win.toWord < beat.words.length ? wordSec(win.toWord, beat.endSec) : beat.endSec;
    const dur = Math.max(0.2, t1 - t0);
    const times = [t0 + Math.min(0.3, dur * 0.15), t0 + dur * 0.5, t1 - Math.min(0.15, dur * 0.1)];
    const startKf = activeKeyframe(timed, times[0]!);
    beatShotKeys.push(shotKey(startKf));
    if (startKf.sec >= beat.startSec - 0.05 || timed.some((k) => k.sec > beat.startSec && k.sec < beat.endSec)) beatsWithOwnShot += 1;

    const poses: THREE.Vector3[] = [];
    beatPoses.push({ beat, poses });
    times.forEach((t, sampleIdx) => {
      const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wordMap, t);
      const layout = solveActPlacements(scene, activeAct, actLocalSec);
      const walls = getActWallBoxes(activeAct.environment);
      // The set's own buildings and trees, near enough to matter (as the fitted solver reads them).
      const scenery = getActSceneryBoxes(activeAct.environment);
      const room = roomInteriorBounds(walls);
      const pose = evaluateCameraAt({ scene, wordMap, layout, timeSec: t, wallBoxes: walls });
      poses.push(pose.position.clone(), pose.target.clone());
      cam.position.copy(pose.position);
      cam.fov = pose.fovDeg;
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
      cam.lookAt(pose.target);
      cam.updateMatrixWorld(true);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();

      const kf = activeKeyframe(timed, t);
      const shot = kf.kf.framing.kind === "preset" ? kf.kf.framing.shot : "manual";
      const subjectId = kf.kf.framing.kind === "preset" ? kf.kf.framing.subjectId : subjectFromView(layout, pose.position, pose.target);
      const subjectEntity = subjectId ? layout.entities.get(subjectId) : undefined;
      const subject = subjectEntity && subjectId && hiddenUntilFall(subjectId, t, activeAct.id) ? { ...subjectEntity, visible: false } : subjectEntity;

      // Camera must be outside every solid and above the ground.
      if (pose.position.y < 0.1) {
        add({ severity: "fail", code: "CAMERA_INSIDE_GEOMETRY", beatId: beat.beatId, timeSec: t, message: "Camera is below the ground." });
      }
      const onlooker = kf.kf.framing.kind === "preset" && (shot === "pov" || shot === "first_person") ? kf.kf.framing.fromId : undefined;
      for (const [id, e] of layout.entities) {
        if (e.visible === false || e.mode === "hold" || id === onlooker) continue;
        if (e.worldBox.clone().expandByScalar(0.06).containsPoint(pose.position)) {
          add({ severity: "fail", code: "CAMERA_INSIDE_GEOMETRY", beatId: beat.beatId, timeSec: t, message: `Camera is inside '${id}'.` });
          break;
        }
      }
      for (const w of walls) {
        if (w.containsPoint(pose.position)) {
          add({ severity: "fail", code: "CAMERA_INSIDE_GEOMETRY", beatId: beat.beatId, timeSec: t, message: "Camera is inside a wall." });
        }
      }
      if (scenery.some((b) => b.containsPoint(pose.position))) {
        add({ severity: "fail", code: "CAMERA_INSIDE_GEOMETRY", beatId: beat.beatId, timeSec: t, message: "Camera is inside the set's scenery (a building or a tree)." });
      }
      const p0 = pose.position;
      if (room && (p0.x <= room.minX || p0.x >= room.maxX || p0.z <= room.minZ || p0.z >= room.maxZ)) {
        add({ severity: "fail", code: "CAMERA_INSIDE_GEOMETRY", beatId: beat.beatId, timeSec: t, message: "Camera is outside the room." });
      }

      if (!subject || subject.visible === false) {
        const anyVisible = [...layout.entities.values()].some((e) => e.visible !== false);
        if (anyVisible) {
          add({ severity: "fail", code: "SUBJECT_OFFSCREEN", beatId: beat.beatId, timeSec: t, message: "The camera shows none of the film's subjects." });
        }
        samples.push({ beatId: beat.beatId, timeSec: t, shot, subjectId: subjectId ?? null, visible01: 0, height01: 0, centerNdc: [0, 0] });
        return;
      }
      // Region of interest: a close-up of a person frames head and shoulders, a medium shot the
      // upper body; cropping the rest is intended, not a defect.
      const cls0 = SHOT_CLASS[shot] ?? "medium";
      const region = subject.worldBox.clone();
      if (subject.kind === "actor" && cls0 !== "wide") {
        const h = region.max.y - region.min.y;
        region.min.y = region.max.y - h * (cls0 === "close" ? 0.32 : 0.65);
      }
      const proj = projectBox(region, cam);
      samples.push({ beatId: beat.beatId, timeSec: t, shot, subjectId: subjectId ?? null, visible01: proj.visible01, height01: proj.height01, centerNdc: proj.center });
      if (sampleIdx === 1) {
        midSamples += 1;
        if (Math.abs(proj.center[0]) < 0.07) centred += 1;
        // Other people: whole in frame or out of it, not sliced by the frame edge.
        for (const other of layout.entities.values()) {
          if (other.kind !== "actor" || other.visible === false || other.id === subject.id) continue;
          const op = projectBox(other.worldBox, cam);
          if (op.visible01 > 0.08 && op.visible01 < 0.8) {
            add({ severity: "warn", code: "EDGE_CUT_PERSON", beatId: beat.beatId, timeSec: t, message: `'${other.id}' is cut by the frame edge (${Math.round(op.visible01 * 100)}% in frame).` });
          }
        }
      }

      if (proj.visible01 < 0.5 || Math.abs(proj.center[0]) > 0.92 || Math.abs(proj.center[1]) > 0.92) {
        add({ severity: "fail", code: "SUBJECT_OFFSCREEN", beatId: beat.beatId, timeSec: t, message: `'${subjectId}' is mostly off screen (${Math.round(proj.visible01 * 100)}% visible).` });
      } else {
        const cls = SHOT_CLASS[shot] ?? "medium";
        const min = MIN_HEIGHT[cls];
        if (proj.height01 < min * 0.6) {
          add({ severity: "fail", code: "SUBJECT_TOO_SMALL", beatId: beat.beatId, timeSec: t, message: `'${subjectId}' fills ${Math.round(proj.height01 * 100)}% of the frame height in a ${cls} shot (min ${Math.round(min * 100)}%).` });
        } else if (proj.height01 < min && sampleIdx === 1) {
          add({ severity: "warn", code: "SUBJECT_TOO_SMALL", beatId: beat.beatId, timeSec: t, message: `'${subjectId}' is small for a ${cls} shot (${Math.round(proj.height01 * 100)}%).` });
        }
      }

      // Line of sight from camera to the subject's centre.
      const centre = subject.worldBox.getCenter(new THREE.Vector3());
      const blocker = [...layout.entities].find(
        ([id, e]) => id !== subjectId && e.visible !== false && !isRelated(e, subject) && segmentHitsBox(pose.position, centre, e.worldBox),
      );
      const wallBlock = walls.some((w) => segmentHitsBox(pose.position, centre, w));
      const subjectDist = pose.position.distanceTo(centre);
      const nearScenery = scenery.filter((b) => b.distanceToPoint(centre) < 32 && b.distanceToPoint(pose.position) < subjectDist);
      const sceneryBlock = nearScenery.some((b) => !b.containsPoint(centre) && segmentHitsBox(pose.position, centre, b));
      if (blocker || wallBlock || sceneryBlock) {
        const by = blocker ? `'${blocker[0]}'` : wallBlock ? "a wall" : "the set's scenery (a building or a tree)";
        add({ severity: "fail", code: "LINE_OF_SIGHT_BLOCKED", beatId: beat.beatId, timeSec: t, message: `View of '${subjectId}' is blocked by ${by}.` });
      } else {
        // A tree or building between the lens and the subject that swallows much of the frame.
        const cover = nearScenery.reduce((m, b) => Math.max(m, frameCoverage01(b, cam)), 0);
        if (cover > 0.25) {
          add({
            severity: cover > 0.45 ? "fail" : "warn",
            code: "FOREGROUND_OCCLUDER",
            beatId: beat.beatId,
            timeSec: t,
            message: `Foreground scenery covers ${Math.round(cover * 100)}% of the frame in front of '${subjectId}'.`,
          });
        }
      }

      // Optional: the beat's intended focus must be in frame at mid-beat.
      const focus = opts.focusByBeat?.[beat.beatId];
      if (sampleIdx === 1 && focus && focus !== "place" && focus !== subjectId) {
        const fe = layout.entities.get(focus);
        const fp = fe ? projectBox(fe.worldBox, cam) : null;
        if (!fp || fp.visible01 < 0.5) {
          add({ severity: "fail", code: "FOCUS_NOT_IN_FRAME", beatId: beat.beatId, timeSec: t, message: `The beat is about '${focus}' but it is not in frame.` });
        }
      }
    });
  }

  // Camera motion inside each beat: the position or the aim must travel a visible amount.
  beatPoses.forEach(({ beat: b, poses: p }) => {
    const [firstPos, firstAim] = [p[0], p[1]];
    const [lastPos, lastAim] = [p[p.length - 2], p[p.length - 1]];
    if (!firstPos || !firstAim || !lastPos || !lastAim) return;
    const dist = Math.max(0.5, firstPos.distanceTo(firstAim));
    const travel = firstPos.distanceTo(lastPos) + 0.5 * firstAim.distanceTo(lastAim);
    if (travel / dist > 0.04 * Math.min(1, (b.endSec - b.startSec) / 2)) movingBeats += 1;
  });
  const beatsN = Math.max(1, wordMap.beats.length);
  if (movingBeats / beatsN < 0.5) {
    add({ severity: "warn", code: "STATIC_CAMERA", message: `The camera barely moves in ${beatsN - movingBeats} of ${beatsN} beats.` });
  }
  // Rule of thirds is a landscape convention; vertical video centres its subject on purpose.
  if (scene.canvasFormat === "16:9" && midSamples > 0 && centred / midSamples > 0.7) {
    add({ severity: "warn", code: "CENTRED_FRAMING", message: `The subject sits dead centre in ${Math.round((centred / midSamples) * 100)}% of beats.` });
  }
  // Intent fidelity: what the story needs must exist in the film.
  if (opts.requiredEntityIds) {
    const present = new Set([
      ...scene.cast.map((c) => c.id),
      ...scene.props.map((p) => p.id),
      ...scene.scenes.flatMap((a) => a.props.map((p) => p.id)),
    ]);
    const missing = opts.requiredEntityIds.filter((id) => !present.has(id));
    if (missing.length > 0) {
      add({ severity: "fail", code: "INTENT_PROP_MISSING", message: `Missing from the film: ${missing.join(", ")}.` });
    }
  }

  // Variety.
  let maxRun = 1;
  let run = 1;
  for (let i = 1; i < beatShotKeys.length; i += 1) {
    run = beatShotKeys[i] === beatShotKeys[i - 1] ? run + 1 : 1;
    maxRun = Math.max(maxRun, run);
  }
  if (maxRun >= 3) {
    add({ severity: "warn", code: "MONOTONOUS_SHOTS", message: `${maxRun} beats in a row use the same shot.` });
  }
  const kinds = new Set(timed.map((k) => (k.kf.framing.kind === "preset" ? k.kf.framing.shot : "manual")));

  // Collapse duplicate issues (same code+beat) to keep reports readable.
  const seen = new Set<string>();
  const unique = issues.filter((i) => {
    const key = `${i.code}|${i.beatId ?? ""}|${i.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const failCount = unique.filter((i) => i.severity === "fail").length;
  return {
    ok: failCount === 0,
    aspect: scene.canvasFormat,
    samples,
    issues: unique,
    metrics: {
      beats: wordMap.beats.length,
      shots: timed.length,
      beatsWithOwnShot01: wordMap.beats.length ? beatsWithOwnShot / wordMap.beats.length : 0,
      maxSameShotRun: maxRun,
      distinctShotKinds: kinds.size,
      movingBeats01: movingBeats / beatsN,
      centred01: midSamples ? centred / midSamples : 0,
      failCount,
      warnCount: unique.length - failCount,
    },
  };
}
