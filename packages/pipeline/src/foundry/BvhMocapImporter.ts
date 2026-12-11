import { type MotionClipSpec, MotionClipSpecSchema, type MotionIntent } from "@mehan-studio/schema";
import * as THREE from "three";

/**
 * BVH motion capture → a `mehan-rig/v1` humanoid motion clip, in TypeScript so it runs on any
 * device (no Blender, no Python).
 *
 * The retarget is geometric: forward kinematics gives every joint's world position per frame,
 * and each rig value is measured from those positions in the actor's own body frame (arm and
 * leg swings, elbow and knee bends, spine lean and twist, head turn). Joint names, rest poses,
 * axis orders and units of the source skeleton therefore do not matter.
 */

export interface BvhJoint {
  name: string;
  offset: THREE.Vector3;
  channels: string[];
  /** Index of this joint's first channel in a frame row. */
  channelStart: number;
  parent: number;
  /** End-site offset (for leaf joints), used to aim the head. */
  endOffset?: THREE.Vector3;
}

export interface ParsedBvh {
  joints: BvhJoint[];
  frameTimeSec: number;
  frames: number[][];
}

export function parseBvh(text: string): ParsedBvh {
  const tokens = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const next = () => {
    const t = tokens[i++];
    if (t === undefined) throw new Error("Unexpected end of BVH file.");
    return t;
  };
  const num = () => {
    const v = Number(next());
    if (!Number.isFinite(v)) throw new Error(`Bad number in BVH near token ${i}.`);
    return v;
  };
  if (next().toUpperCase() !== "HIERARCHY") throw new Error("Not a BVH file (missing HIERARCHY).");
  const joints: BvhJoint[] = [];
  let channelCount = 0;
  const readJoint = (parent: number) => {
    const name = next();
    if (next() !== "{") throw new Error(`Expected "{" after joint ${name}.`);
    const joint: BvhJoint = { name, offset: new THREE.Vector3(), channels: [], channelStart: channelCount, parent };
    const idx = joints.length;
    joints.push(joint);
    for (;;) {
      const t = next();
      const T = t.toUpperCase();
      if (T === "OFFSET") joint.offset.set(num(), num(), num());
      else if (T === "CHANNELS") {
        const n = num();
        for (let k = 0; k < n; k += 1) joint.channels.push(next().toLowerCase());
        joint.channelStart = channelCount;
        channelCount += n;
      } else if (T === "JOINT") readJoint(idx);
      else if (T === "END") {
        next(); // "Site"
        next(); // "{"
        if (next().toUpperCase() !== "OFFSET") throw new Error("Expected OFFSET in End Site.");
        joint.endOffset = new THREE.Vector3(num(), num(), num());
        next(); // "}"
      } else if (t === "}") return;
      else throw new Error(`Unexpected token "${t}" in BVH hierarchy.`);
    }
  };
  if (next().toUpperCase() !== "ROOT") throw new Error("BVH hierarchy must start with ROOT.");
  readJoint(-1);
  while (i < tokens.length && tokens[i]!.toUpperCase() === "ROOT") {
    i += 1;
    readJoint(-1);
  }
  if (next().toUpperCase() !== "MOTION") throw new Error("Missing MOTION section.");
  next(); // "Frames:"
  const frameCount = num();
  next(); // "Frame"
  next(); // "Time:"
  const frameTimeSec = num();
  const frames: number[][] = [];
  for (let f = 0; f < frameCount; f += 1) {
    const row: number[] = [];
    for (let c = 0; c < channelCount; c += 1) row.push(num());
    frames.push(row);
  }
  if (frames.length < 2) throw new Error("BVH needs at least two frames.");
  if (!(frameTimeSec > 0)) throw new Error("BVH frame time must be positive.");
  return { joints, frameTimeSec, frames };
}

/** World position and rotation of every joint for one frame. */
function forwardKinematics(bvh: ParsedBvh, row: readonly number[]): { pos: THREE.Vector3[]; rot: THREE.Quaternion[] } {
  const pos: THREE.Vector3[] = [];
  const rot: THREE.Quaternion[] = [];
  const axis = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const q = new THREE.Quaternion();
  bvh.joints.forEach((j, idx) => {
    const local = new THREE.Quaternion();
    const t = j.offset.clone();
    j.channels.forEach((ch, k) => {
      const v = row[j.channelStart + k] ?? 0;
      if (ch.endsWith("position")) {
        if (ch[0] === "x") t.x = v;
        else if (ch[0] === "y") t.y = v;
        else t.z = v;
      } else if (ch.endsWith("rotation")) {
        local.multiply(q.setFromAxisAngle(axis[ch[0] as "x" | "y" | "z"], THREE.MathUtils.degToRad(v)));
      }
    });
    if (j.parent < 0) {
      pos[idx] = t;
      rot[idx] = local;
    } else {
      pos[idx] = t.applyQuaternion(rot[j.parent]!).add(pos[j.parent]!);
      rot[idx] = rot[j.parent]!.clone().multiply(local);
    }
  });
  return { pos, rot };
}

type Role =
  | "hips"
  | "chest"
  | "neck"
  | "head"
  | "l_upperarm"
  | "l_forearm"
  | "l_hand"
  | "r_upperarm"
  | "r_forearm"
  | "r_hand"
  | "l_thigh"
  | "l_shin"
  | "l_foot"
  | "r_thigh"
  | "r_shin"
  | "r_foot";

/** Common skeleton naming (Mixamo/Biovision/Motionbuilder `LeftArm`, CMU `lhumerus`, `L_Elbow`, …). */
const ROLE_PATTERNS: Array<[Role, RegExp]> = [
  ["l_forearm", /^(left_?fore_?arm|l_?forearm|lradius|l_?elbow|left_?elbow|leftlowerarm|l_?lowerarm)$/],
  ["r_forearm", /^(right_?fore_?arm|r_?forearm|rradius|r_?elbow|right_?elbow|rightlowerarm|r_?lowerarm)$/],
  ["l_upperarm", /^(left_?arm|left_?upper_?arm|l_?upperarm|lhumerus)$/],
  ["r_upperarm", /^(right_?arm|right_?upper_?arm|r_?upperarm|rhumerus)$/],
  ["l_hand", /^(left_?hand|l_?hand|lwrist|l_?wrist|left_?wrist)$/],
  ["r_hand", /^(right_?hand|r_?hand|rwrist|r_?wrist|right_?wrist)$/],
  ["l_thigh", /^(left_?up_?leg|left_?thigh|l_?thigh|lfemur|leftupperleg|l_?upleg)$/],
  ["r_thigh", /^(right_?up_?leg|right_?thigh|r_?thigh|rfemur|rightupperleg|r_?upleg)$/],
  ["l_shin", /^(left_?leg|left_?shin|l_?shin|ltibia|l_?knee|left_?knee|leftlowerleg|l_?calf|left_?calf)$/],
  ["r_shin", /^(right_?leg|right_?shin|r_?shin|rtibia|r_?knee|right_?knee|rightlowerleg|r_?calf|right_?calf)$/],
  ["l_foot", /^(left_?foot|l_?foot|lfoot|l_?ankle|left_?ankle)$/],
  ["r_foot", /^(right_?foot|r_?foot|rfoot|r_?ankle|right_?ankle)$/],
  ["head", /^(head)$/],
  ["neck", /^(neck|neck1|upperneck|lowerneck)$/],
  ["chest", /^(spine2|spine1|chest|upper_?chest|thorax|spine3|upperback)$/],
  ["hips", /^(hips|hip|pelvis|root)$/],
];

/** Names that mean a limb root only when the skeleton has no clearer one (SMPL `L_Shoulder`, `L_Hip`). */
const ROLE_FALLBACKS: Array<[Role, RegExp]> = [
  ["l_upperarm", /^(l_?shoulder|left_?shoulder)$/],
  ["r_upperarm", /^(r_?shoulder|right_?shoulder)$/],
  ["l_thigh", /^(l_?hip|left_?hip)$/],
  ["r_thigh", /^(r_?hip|right_?hip)$/],
];

function mapRoles(joints: readonly BvhJoint[]): Partial<Record<Role, number>> {
  const out: Partial<Record<Role, number>> = {};
  joints.forEach((j, idx) => {
    const key = j.name.toLowerCase().replace(/^(mixamorig:|bip01_?|b_)/, "").replace(/[\s.-]+/g, "_");
    for (const [role, re] of ROLE_PATTERNS) {
      // The first match per role wins, except the chest, which takes the highest spine joint.
      if (re.test(key) && (out[role] === undefined || role === "chest")) {
        out[role] = idx;
        break;
      }
    }
  });
  joints.forEach((j, idx) => {
    const key = j.name.toLowerCase().replace(/^(mixamorig:|bip01_?|b_)/, "").replace(/[\s.-]+/g, "_");
    for (const [role, re] of ROLE_FALLBACKS) {
      if (out[role] === undefined && re.test(key)) out[role] = idx;
    }
  });
  if (out.hips === undefined) out.hips = 0;
  return out;
}

export interface BvhImportOptions {
  id: string;
  titleEn?: string;
  titleId?: string;
  intent?: MotionIntent;
  /** Keys per second in the clip (default 15). */
  sampleFps?: number;
  /** Trim the take (seconds). */
  startSec?: number;
  maxDurationSec?: number;
  /**
   * Carry the take's travel (root translation and turn) into the clip. Such a clip leaves its
   * mark, so it is an `exit` clip; otherwise the clip plays in place and the stage moves the
   * actor (`walkTo`). Default: in place.
   */
  keepRootMotion?: boolean;
  loop?: boolean;
}

export interface BvhImportResult {
  clip: MotionClipSpec;
  /** Skeleton joints matched to rig roles, and the roles the take lacks. */
  matched: Partial<Record<Role, string>>;
  missing: Role[];
  sourceFrames: number;
  /** How far the take travels, in body heights (for blocking an in-place clip with `walkTo`). */
  rootTravelH: number;
}

const round = (v: number) => +v.toFixed(4);

/** Retargets a parsed BVH take onto the humanoid rig contract (see the module note). */
export function retargetBvhToHumanoidClip(bvh: ParsedBvh, options: BvhImportOptions): BvhImportResult {
  const roles = mapRoles(bvh.joints);
  const need: Role[] = ["hips", "chest", "l_upperarm", "l_forearm", "r_upperarm", "r_forearm", "l_thigh", "l_shin", "r_thigh", "r_shin"];
  const missing = need.filter((r) => roles[r] === undefined);
  if (missing.includes("l_upperarm") && missing.includes("r_upperarm") && missing.includes("l_thigh")) {
    throw new Error("This BVH skeleton has no recognisable arms or legs (expected names like LeftArm, LeftUpLeg).");
  }
  const P = (fk: { pos: THREE.Vector3[] }, r: Role) => (roles[r] !== undefined ? fk.pos[roles[r]!] : undefined);

  const sampleFps = Math.max(5, Math.min(30, options.sampleFps ?? 15));
  const takeSec = (bvh.frames.length - 1) * bvh.frameTimeSec;
  const startSec = Math.max(0, Math.min(takeSec - 0.2, options.startSec ?? 0));
  const durationSec = round(Math.max(0.2, Math.min(12, options.maxDurationSec ?? 12, takeSec - startSec)));
  const sampleCount = Math.max(2, Math.round(durationSec * sampleFps) + 1);

  const up = new THREE.Vector3(0, 1, 0);
  const frameOf = (fk: { pos: THREE.Vector3[] }) => {
    const hips = fk.pos[roles.hips!]!;
    const right = (P(fk, "r_thigh") ?? hips).clone().sub(P(fk, "l_thigh") ?? hips).setY(0);
    if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
    right.normalize();
    const fwd = new THREE.Vector3().crossVectors(up, right).normalize();
    const left = right.clone().negate();
    return { hips, right, fwd, body: (v: THREE.Vector3) => ({ f: v.dot(fwd), y: v.dot(up), l: v.dot(left) }) };
  };
  /** Spine and head angles of one pose, before the rest-pose bias is removed. */
  const torso = (fk: { pos: THREE.Vector3[]; rot: THREE.Quaternion[] }, restFwd: THREE.Vector3) => {
    const { hips, right, body } = frameOf(fk);
    const out: Record<string, number> = {};
    const chest = P(fk, "chest") ?? P(fk, "neck");
    if (chest) {
      const s2 = body(chest.clone().sub(hips));
      out.spine_pitch = Math.atan2(s2.f, s2.y);
      const lSh = P(fk, "l_upperarm");
      const rSh = P(fk, "r_upperarm");
      if (lSh && rSh) {
        const sh = rSh.clone().sub(lSh).setY(0).normalize();
        out.spine_twist = Math.atan2(new THREE.Vector3().crossVectors(right, sh).dot(up), right.dot(sh));
      }
    }
    if (roles.head !== undefined) {
      // Aim of the face: the rest-pose forward carried by the head's world rotation.
      const face = body(restFwd.clone().applyQuaternion(fk.rot[roles.head]!));
      out.neck_yaw = Math.atan2(face.l, face.f) - (out.spine_twist ?? 0);
      out.head_pitch = Math.atan2(-face.y, Math.hypot(face.f, face.l)) - (out.spine_pitch ?? 0);
    }
    return out;
  };
  // The all-zero pose is the skeleton's rest (standing straight, facing its forward).
  const restFk = forwardKinematics(bvh, bvh.frames[0]!.map(() => 0));
  const restFwd = frameOf(restFk).fwd.clone();
  const bias = torso(restFk, restFwd);
  const samples: Array<Record<string, number>> = [];
  const rootT: Array<[number, number, number]> = [];
  const rootYaw: number[] = [];
  let hipsY0 = 0;
  let unitsPerBody = 1;
  let origin = new THREE.Vector3();
  let yaw0 = 0;

  for (let s = 0; s < sampleCount; s += 1) {
    const t = Math.min(durationSec, (s / (sampleCount - 1)) * durationSec);
    const fIdx = Math.min(bvh.frames.length - 1, Math.round((startSec + t) / bvh.frameTimeSec));
    const fk = forwardKinematics(bvh, bvh.frames[fIdx]!);
    // Body frame: up, right (hip line, levelled) and forward = up × right.
    const { hips, fwd, body } = frameOf(fk);

    if (s === 0) {
      hipsY0 = hips.y;
      // Standing hip height is ~53% of body height; that sizes the take's units.
      const lowest = Math.min(P(fk, "l_foot")?.y ?? 0, P(fk, "r_foot")?.y ?? 0, hips.y);
      unitsPerBody = Math.max(1e-6, (hips.y - lowest) / 0.53);
      origin = hips.clone();
      yaw0 = Math.atan2(fwd.x, fwd.z);
    }

    const v: Record<string, number> = {};
    const limb = (side: "l" | "r", upper: Role, lower: Role, end: Role | undefined) => {
      const a = P(fk, upper);
      const b = P(fk, lower);
      if (!a || !b) return null;
      const seg = body(b.clone().sub(a));
      const out = side === "l" ? seg.l : -seg.l;
      const swingPitch = Math.atan2(seg.f, Math.hypot(seg.y, out));
      const swingAbduct = Math.atan2(out, -seg.y);
      let bend = 0;
      const c = end ? P(fk, end) : undefined;
      if (c) {
        const u = b.clone().sub(a).normalize();
        const w = c.clone().sub(b).normalize();
        bend = Math.acos(Math.max(-1, Math.min(1, u.dot(w))));
      }
      return { pitch: swingPitch, abduct: swingAbduct, bend };
    };
    for (const side of ["l", "r"] as const) {
      const arm = limb(side, `${side}_upperarm`, `${side}_forearm`, roles[`${side}_hand`] !== undefined ? `${side}_hand` : undefined);
      if (arm) {
        v[`shoulder_${side}_pitch`] = arm.pitch;
        v[`shoulder_${side}_abduct`] = arm.abduct;
        v[`elbow_${side}_bend`] = arm.bend;
      }
      const leg = limb(side, `${side}_thigh`, `${side}_shin`, roles[`${side}_foot`] !== undefined ? `${side}_foot` : undefined);
      if (leg) {
        v[`hip_${side}_pitch`] = leg.pitch;
        v[`hip_${side}_abduct`] = Math.max(-0.32, leg.abduct);
        v[`knee_${side}_bend`] = leg.bend;
        // Soles stay flat: the ankle cancels the shin's pitch (as the rig does).
        v[`ankle_${side}_pitch`] = Math.max(-0.7, Math.min(0.5, (leg.bend - leg.pitch) * 0.85));
      }
    }
    const t2 = torso(fk, restFwd);
    for (const [k, val] of Object.entries(t2)) v[k] = val - (bias[k] ?? 0);
    v.hips_height = (hips.y - hipsY0) / unitsPerBody;
    samples.push(v);

    const d = hips.clone().sub(origin);
    const c0 = Math.cos(-yaw0);
    const s0 = Math.sin(-yaw0);
    rootT.push([round((d.x * c0 + d.z * s0) / unitsPerBody), 0, round((-d.x * s0 + d.z * c0) / unitsPerBody)]);
    let dy = Math.atan2(fwd.x, fwd.z) - yaw0;
    const prev = rootYaw[rootYaw.length - 1];
    if (prev !== undefined) {
      const p = THREE.MathUtils.degToRad(prev);
      while (dy - p > Math.PI) dy -= Math.PI * 2;
      while (dy - p < -Math.PI) dy += Math.PI * 2;
    }
    rootYaw.push(THREE.MathUtils.radToDeg(dy));
  }

  const times = samples.map((_, s) => round(Math.min(durationSec, (s / (sampleCount - 1)) * durationSec)));
  const tracks: MotionClipSpec["tracks"] = [];
  const ids = Object.keys(samples[0] ?? {});
  for (const id of ids) {
    tracks.push({
      target: `joint:${id}`,
      channel: "value",
      ...(id === "hips_height" ? { unit: "h" as const } : {}),
      keys: samples.map((sv, s) => [times[s]!, round(sv[id] ?? 0), "linear"] as [number, number, "linear"]),
    });
  }
  if (options.keepRootMotion) {
    tracks.push({ target: "root", channel: "translate", unit: "h", keys: rootT.map((p, s) => [times[s]!, p, "linear"] as [number, [number, number, number], "linear"]) });
    tracks.push({ target: "root", channel: "rotateDeg", keys: rootYaw.map((y, s) => [times[s]!, [0, round(y), 0], "linear"] as [number, [number, number, number], "linear"]) });
  }

  const travelled = Math.hypot(...(rootT[rootT.length - 1] ?? [0, 0, 0]));
  const intent: MotionIntent = options.keepRootMotion ? "exit" : (options.intent ?? (travelled > 0.3 ? "locomotion" : "gesture"));
  const title = options.titleEn?.trim() || options.id.replace(/-/g, " ");
  const clip = MotionClipSpecSchema.parse({
    id: options.id,
    titleEn: title,
    titleId: options.titleId?.trim() || title,
    scope: "humanoid",
    requires: { rig: "humanoid" },
    intent,
    tags: ["mocap", "bvh"],
    durationSec,
    loop: Boolean(options.loop) && (intent === "idle_loop" || intent === "locomotion"),
    tracks,
  });
  const matched: Partial<Record<Role, string>> = {};
  for (const [r, idx] of Object.entries(roles)) matched[r as Role] = bvh.joints[idx as number]!.name;
  return { clip, matched, missing, sourceFrames: bvh.frames.length, rootTravelH: round(travelled) };
}

/** Parse and retarget in one step. */
export function importBvhMocap(text: string, options: BvhImportOptions): BvhImportResult {
  return retargetBvhToHumanoidClip(parseBvh(text), options);
}
