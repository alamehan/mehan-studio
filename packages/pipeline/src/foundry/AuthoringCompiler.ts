import * as THREE from "three";
import type { DeclarativeFoundryNode, DeclarativeFoundrySpec } from "./CustomAssetFoundry.js";

export interface HumanoidAuthoringRigSpec {
  rootName?: string;
  hips: [number, number] | [number, number, number];
  spine: [number, number] | [number, number, number];
  neck: [number, number] | [number, number, number];
  head: [number, number] | [number, number, number];
  shoulder: [number, number] | [number, number, number];
  elbow: [number, number] | [number, number, number];
  wrist?: [number, number] | [number, number, number] | null;
  hip: [number, number] | [number, number, number];
  knee: [number, number] | [number, number, number];
  ankle: [number, number] | [number, number, number];
  jaw?: [number, number] | [number, number, number] | null;
  hipAbduct?: boolean;
  sockets?: {
    hand_l?: [number, number] | [number, number, number];
    head_top?: [number, number] | [number, number, number];
    back?: [number, number] | [number, number, number];
  };
}

export interface FoundryPatchV1 {
  kind: "mehan.foundry-patch/v1";
  targetAssetId: string;
  setFields?: Record<string, unknown>;
  setRig?: Record<string, unknown>;
  setBones?: Record<string, Array<Record<string, unknown>>>;
  upsertNodes?: Record<string, Array<Record<string, unknown>>>;
  deleteNodes?: string[];
}

const HUMANOID_JOINTS: Record<
  string,
  {
    type: "revolute" | "prismatic";
    axis: [number, number, number];
    min?: number;
    max?: number;
  }
> = {
  hips_height: { type: "prismatic", axis: [0, 1, 0] },
  spine_pitch: { type: "revolute", axis: [1, 0, 0], min: -0.35, max: 0.9 },
  spine_twist: { type: "revolute", axis: [0, 1, 0], min: -0.8, max: 0.8 },
  neck_yaw: { type: "revolute", axis: [0, 1, 0], min: -1.2, max: 1.2 },
  head_pitch: { type: "revolute", axis: [1, 0, 0], min: -0.5, max: 0.6 },
  jaw_open: { type: "revolute", axis: [1, 0, 0], min: 0, max: 0.35 },
  shoulder_l_pitch: { type: "revolute", axis: [-1, 0, 0], min: -1.25, max: 3.1 },
  shoulder_l_abduct: { type: "revolute", axis: [0, 0, 1], min: -0.72, max: 2.8 },
  elbow_l_bend: { type: "revolute", axis: [-1, 0, 0], min: 0, max: 2.65 },
  wrist_l_bend: { type: "revolute", axis: [-1, 0, 0], min: -1.0, max: 1.0 },
  hip_l_pitch: { type: "revolute", axis: [-1, 0, 0], min: -0.95, max: 2.0 },
  hip_l_abduct: { type: "revolute", axis: [0, 0, 1], min: -0.35, max: 0.95 },
  knee_l_bend: { type: "revolute", axis: [1, 0, 0], min: 0, max: 2.4 },
  ankle_l_pitch: { type: "revolute", axis: [-1, 0, 0], min: -0.7, max: 0.5 },
};

const r6 = (v: number): number => {
  const x = Math.round(v * 1e6) / 1e6;
  return Object.is(x, -0) ? 0 : x;
};
const r3 = (v: number): number => {
  const x = Math.round(v * 1e3) / 1e3;
  return Object.is(x, -0) ? 0 : x;
};
const v3 = (a: unknown, label: string): [number, number, number] => {
  if (
    !Array.isArray(a) ||
    (a.length !== 2 && a.length !== 3) ||
    typeof a[0] !== "number" ||
    typeof a[1] !== "number"
  ) {
    throw new Error(`humanoidRig.${label} must be [x, y] or [x, y, z]`);
  }
  return [a[0], a[1], a.length === 3 && typeof a[2] === "number" ? a[2] : 0];
};
const sub = (
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] => [r6(a[0] - b[0]), r6(a[1] - b[1]), r6(a[2] - b[2])];
const isZero = (t: [number, number, number]): boolean =>
  t[0] === 0 && t[1] === 0 && t[2] === 0;
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/**
 * Extracts and parses JSON from either a raw JSON string or a complete external AI chat reply
 * containing a blueprint header and a fenced ```` ```json ... ``` ```` code block.
 */
export function extractJsonFromAiReply(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Empty JSON input.");
  }
  try {
    return JSON.parse(trimmed);
  } catch (directErr) {
    const fencedJson = /```(?:json|jsonc)?\s*\n([\s\S]*?)```/i.exec(trimmed);
    if (fencedJson?.[1]) {
      return JSON.parse(fencedJson[1].trim());
    }
    const firstBrace = trimmed.search(/[{[]/);
    const lastBrace = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        // fall through to original error
      }
    }
    throw directErr;
  }
}

export function parseAuthoringColor(v: unknown, pathLabel: string): number {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffff) return v;
  if (typeof v === "string") {
    const s = v.trim();
    let m = /^(?:#|0x)([0-9a-fA-F]{6})$/.exec(s);
    if (m?.[1]) return Number.parseInt(m[1], 16);
    m = /^#([0-9a-fA-F]{3})$/.exec(s);
    if (m?.[1]) {
      return Number.parseInt(
        m[1]
          .split("")
          .map((c) => c + c)
          .join(""),
        16,
      );
    }
  }
  throw new Error(`${pathLabel}: color must be an integer 0..16777215 or "#RRGGBB"`);
}

export function mirrorAuthoringName(name: string): string {
  const swap: Record<string, string> = { l: "r", r: "l", left: "right", right: "left" };
  let changed = false;
  const out = name
    .split("_")
    .map((t) => {
      if (swap[t]) {
        changed = true;
        return swap[t]!;
      }
      return t;
    })
    .join("_");
  return changed ? out : `${name}_mirror`;
}

type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];

const rx = (a: number): Mat3 => [
  [1, 0, 0],
  [0, Math.cos(a), -Math.sin(a)],
  [0, Math.sin(a), Math.cos(a)],
];
const ry = (a: number): Mat3 => [
  [Math.cos(a), 0, Math.sin(a)],
  [0, 1, 0],
  [-Math.sin(a), 0, Math.cos(a)],
];
const rz = (a: number): Mat3 => [
  [Math.cos(a), -Math.sin(a), 0],
  [Math.sin(a), Math.cos(a), 0],
  [0, 0, 1],
];
const mul = (A: Mat3, B: Mat3): Mat3 =>
  A.map((row) =>
    [0, 1, 2].map((j) => row[0] * B[0]![j]! + row[1] * B[1]![j]! + row[2] * B[2]![j]!),
  ) as Mat3;
const D = Math.PI / 180;
const eulerToM = (e: [number, number, number]): Mat3 =>
  mul(mul(rx(e[0] * D), ry(e[1] * D)), rz(e[2] * D));
const mToEuler = (m: Mat3): [number, number, number] => {
  const y = Math.asin(Math.max(-1, Math.min(1, m[0][2])));
  let x: number;
  let z: number;
  if (Math.abs(m[0][2]) < 0.9999999) {
    x = Math.atan2(-m[1][2], m[2][2]);
    z = Math.atan2(-m[0][1], m[0][0]);
  } else {
    x = Math.atan2(m[2][1], m[1][1]);
    z = 0;
  }
  return [r6(x / D), r6(y / D), r6(z / D)];
};

export function mirrorAuthoringNode(
  node: Record<string, unknown>,
  pathLabel = String(node.name ?? "node"),
): Record<string, unknown> {
  const n = clone(node);
  delete n.mirrorX;
  n.name = mirrorAuthoringName(String(n.name ?? "node"));
  if (Array.isArray(n.translation)) {
    const tr = n.translation as [number, number, number];
    n.translation = [r6(-tr[0]), tr[1], tr[2]];
  }
  if (Array.isArray(n.at)) {
    const at = n.at as [number, number, number];
    n.at = [r6(-at[0]), at[1], at[2]];
  }
  if (Array.isArray(n.explodeVec)) {
    const ev = n.explodeVec as [number, number, number];
    n.explodeVec = [r6(-ev[0]), ev[1], ev[2]];
  }
  const rot = (Array.isArray(n.rotationDeg) ? n.rotationDeg : [0, 0, 0]) as [
    number,
    number,
    number,
  ];
  let mirroredRot: [number, number, number] = [rot[0], r6(-rot[1]), r6(-rot[2])];
  const shape = n.shape as { kind?: string; arcDeg?: number } | undefined;
  const arc = shape && shape.kind === "torus" ? (shape.arcDeg ?? 360) : 360;
  if (arc < 360) {
    if (Array.isArray(n.children) && n.children.length > 0) {
      throw new Error(`${pathLabel}: a partial torus (arcDeg < 360) must be a leaf to use mirrorX`);
    }
    const s = (Array.isArray(n.scale) ? n.scale : [1, 1, 1]) as [number, number, number];
    if (Math.abs(s[0] - s[1]) > 1e-9) {
      throw new Error(`${pathLabel}: a mirrored partial torus needs scale x == scale y`);
    }
    mirroredRot = mToEuler(mul(eulerToM(mirroredRot), rz((180 - arc) * D)));
  }
  if (mirroredRot.some((v) => v !== 0) || n.rotationDeg) {
    n.rotationDeg = mirroredRot;
  }
  if (n.joint && typeof n.joint === "object") {
    const j = n.joint as {
      id: string;
      type: string;
      axis: [number, number, number];
    };
    j.id = mirrorAuthoringName(j.id);
    const [ax, ay, az] = j.axis;
    j.axis = j.type === "prismatic" ? [r6(-ax), ay, az] : [ax, r6(-ay), r6(-az)];
  }
  if (Array.isArray(n.children)) {
    n.children = (n.children as Array<Record<string, unknown>>).map((c, i) => {
      if (c.mirrorX === true) {
        throw new Error(
          `${pathLabel}.children[${i}]: nested mirrorX inside a mirrored subtree`,
        );
      }
      return mirrorAuthoringNode(c, `${pathLabel}/${String(c.name ?? i)}`);
    });
  }
  return n;
}

function finalizeNodes(
  nodes: Array<Record<string, unknown>>,
  pathLabel: string,
  pivotWorld: [number, number, number] | null,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  nodes.forEach((raw, i) => {
    const p = `${pathLabel}[${i}]${raw && typeof raw.name === "string" ? `(${raw.name})` : ""}`;
    if (!raw || typeof raw.name !== "string") {
      throw new Error(`${p}: node needs a string "name"`);
    }
    const emit = (node: Record<string, unknown>, isTop: boolean) => {
      const n = clone(node);
      const wantsMirror = n.mirrorX === true;
      delete n.mirrorX;
      if (n.at !== undefined) {
        if (!isTop || !pivotWorld) {
          throw new Error(`${p}: "at" is only allowed on top-level nodes of a boneMeshes slot`);
        }
        if (n.translation !== undefined) {
          throw new Error(`${p}: use either "at" or "translation", not both`);
        }
        const atVec = v3(n.at, "at");
        const rel = sub(atVec, pivotWorld);
        delete n.at;
        if (!isZero(rel)) {
          n.translation = rel;
        }
      }
      if (n.material && typeof n.material === "object") {
        const mat = n.material as Record<string, unknown>;
        if (mat.tintHex !== undefined) {
          mat.tintHex = parseAuthoringColor(mat.tintHex, `${p}.material.tintHex`);
        }
      }
      if (n.light && typeof n.light === "object") {
        const lt = n.light as Record<string, unknown>;
        if (lt.colorHex !== undefined) {
          lt.colorHex = parseAuthoringColor(lt.colorHex, `${p}.light.colorHex`);
        }
      }
      if (Array.isArray(n.children)) {
        n.children = finalizeNodes(
          n.children as Array<Record<string, unknown>>,
          `${p}.children`,
          null,
        );
      }
      return { n, wantsMirror };
    };
    const { n, wantsMirror } = emit(raw, true);
    out.push(n);
    if (wantsMirror) {
      out.push(emit(mirrorAuthoringNode(raw, p), true).n);
    }
  });
  return out;
}

function expandHumanoid(doc: Record<string, unknown>): Array<Record<string, unknown>> {
  const R = doc.humanoidRig as Record<string, unknown>;
  const slots = (doc.boneMeshes ?? {}) as Record<string, Array<Record<string, unknown>>>;
  const W: Record<string, [number, number, number]> = {};
  for (const k of ["hips", "spine", "neck", "head"]) {
    W[k] = v3(R[k], k);
    if (W[k]![0] !== 0) {
      throw new Error(`humanoidRig.${k} must have x = 0`);
    }
  }
  for (const k of ["shoulder", "elbow", "hip", "knee", "ankle"]) {
    W[k] = v3(R[k], k);
    if (!(W[k]![0] > 0)) {
      throw new Error(`humanoidRig.${k} is the LEFT side landmark and must have x > 0`);
    }
  }
  const hasWrist = R.wrist !== undefined && R.wrist !== null;
  if (hasWrist) W.wrist = v3(R.wrist, "wrist");
  const hasJaw = R.jaw !== undefined && R.jaw !== null;
  if (hasJaw) W.jaw = v3(R.jaw, "jaw");
  const hipAbduct = R.hipAbduct !== false;
  const sockets = (R.sockets ?? {}) as Record<string, unknown>;

  for (const k of Object.keys(slots)) {
    const base = k.replace(/_r_/, "_l_");
    const known = k === "root" || Boolean(HUMANOID_JOINTS[base]) || k === "jaw_open";
    if (!known) {
      throw new Error(`boneMeshes: unknown slot "${k}"`);
    }
  }

  const mx = (p: [number, number, number]): [number, number, number] => [r6(-p[0]), p[1], p[2]];
  const Hh = W.hips![1];

  const jointFor = (id: string) => {
    const base = HUMANOID_JOINTS[id.replace(/_r_/, "_l_")]!;
    if (id === "hips_height") {
      return {
        id,
        type: "prismatic",
        axis: [0, 1, 0],
        min: r3(-0.55 * Hh),
        max: r3(0.28 * Hh),
        initial: 0,
      };
    }
    let axis = base.axis;
    if (/_r_/.test(id)) axis = [axis[0], r6(-axis[1]), r6(-axis[2])];
    return {
      id,
      type: base.type,
      axis: [...axis],
      min: base.min,
      max: base.max,
      initial: 0,
    };
  };

  const slotNodes = (id: string, world: [number, number, number]) => {
    let list: Array<Record<string, unknown>> = [];
    if (/_r_/.test(id)) {
      const leftId = id.replace(/_r_/, "_l_");
      list = (slots[leftId] ?? [])
        .filter((n) => n.mirrorX !== false)
        .map((n) => mirrorAuthoringNode(n, `boneMeshes.${leftId}/${String(n.name ?? "node")}`));
      list.push(...(slots[id] ?? []));
    } else {
      list = (slots[id] ?? []).map((n) => {
        if (/_l_/.test(id) && n.mirrorX !== undefined) {
          const c = clone(n);
          delete c.mirrorX;
          return c;
        }
        return n;
      });
    }
    return finalizeNodes(list, `boneMeshes.${id}`, world);
  };

  const pivot = (
    id: string,
    world: [number, number, number],
    parentWorld: [number, number, number],
    children: Array<Record<string, unknown>>,
  ): Record<string, unknown> => {
    const node: Record<string, unknown> = { name: `${id}_pivot` };
    const t = sub(world, parentWorld);
    if (!isZero(t)) node.translation = t;
    node.joint = jointFor(id);
    node.children = children;
    return node;
  };

  const socket = (
    name: string,
    world: [number, number, number],
    parentWorld: [number, number, number],
  ): Record<string, unknown> => {
    const node: Record<string, unknown> = { name };
    const t = sub(world, parentWorld);
    if (!isZero(t)) node.translation = t;
    return node;
  };

  const leg = (s: "l" | "r") => {
    const w = (k: string) => (s === "l" ? W[k]! : mx(W[k]!));
    const ankle = pivot(
      `ankle_${s}_pitch`,
      w("ankle"),
      w("knee"),
      slotNodes(`ankle_${s}_pitch`, w("ankle")),
    );
    const knee = pivot(`knee_${s}_bend`, w("knee"), w("hip"), [
      ...slotNodes(`knee_${s}_bend`, w("knee")),
      ankle,
    ]);
    if (!hipAbduct) {
      return pivot(`hip_${s}_pitch`, w("hip"), W.hips!, [
        ...slotNodes(`hip_${s}_pitch`, w("hip")),
        knee,
      ]);
    }
    const abd = pivot(`hip_${s}_abduct`, w("hip"), w("hip"), [
      ...slotNodes(`hip_${s}_abduct`, w("hip")),
      knee,
    ]);
    return pivot(`hip_${s}_pitch`, w("hip"), W.hips!, [
      ...slotNodes(`hip_${s}_pitch`, w("hip")),
      abd,
    ]);
  };

  const arm = (s: "l" | "r") => {
    const w = (k: string) => (s === "l" ? W[k]! : mx(W[k]!));
    const handSocketWorld = sockets.hand_l
      ? s === "l"
        ? v3(sockets.hand_l, "sockets.hand_l")
        : mx(v3(sockets.hand_l, "sockets.hand_l"))
      : null;
    let tail: Array<Record<string, unknown>>;
    if (hasWrist) {
      const kids = slotNodes(`wrist_${s}_bend`, w("wrist"));
      if (handSocketWorld) kids.push(socket(`socket_hand_${s}`, handSocketWorld, w("wrist")));
      tail = [pivot(`wrist_${s}_bend`, w("wrist"), w("elbow"), kids)];
    } else {
      tail = handSocketWorld ? [socket(`socket_hand_${s}`, handSocketWorld, w("elbow"))] : [];
    }
    const elbow = pivot(`elbow_${s}_bend`, w("elbow"), w("shoulder"), [
      ...slotNodes(`elbow_${s}_bend`, w("elbow")),
      ...tail,
    ]);
    const abd = pivot(`shoulder_${s}_abduct`, w("shoulder"), w("shoulder"), [
      ...slotNodes(`shoulder_${s}_abduct`, w("shoulder")),
      elbow,
    ]);
    return pivot(`shoulder_${s}_pitch`, w("shoulder"), W.spine!, [
      ...slotNodes(`shoulder_${s}_pitch`, w("shoulder")),
      abd,
    ]);
  };

  const headKids = slotNodes("head_pitch", W.head!);
  if (hasJaw) {
    headKids.push(pivot("jaw_open", W.jaw!, W.head!, slotNodes("jaw_open", W.jaw!)));
  }
  if (sockets.head_top) {
    headKids.push(
      socket("socket_head_top", v3(sockets.head_top, "sockets.head_top"), W.head!),
    );
  }
  const head = pivot("head_pitch", W.head!, W.neck!, headKids);
  const neck = pivot("neck_yaw", W.neck!, W.spine!, [
    ...slotNodes("neck_yaw", W.neck!),
    head,
  ]);
  const twistKids = [...slotNodes("spine_twist", W.spine!), arm("l"), arm("r"), neck];
  if (sockets.back) {
    twistKids.push(socket("socket_back", v3(sockets.back, "sockets.back"), W.spine!));
  }
  const twist = pivot("spine_twist", W.spine!, W.spine!, twistKids);
  const spine = pivot("spine_pitch", W.spine!, W.hips!, [
    ...slotNodes("spine_pitch", W.spine!),
    twist,
  ]);
  const hips = pivot("hips_height", W.hips!, [0, 0, 0], [
    ...slotNodes("hips_height", W.hips!),
    leg("l"),
    leg("r"),
    spine,
  ]);
  return [
    {
      name: typeof R.rootName === "string" ? R.rootName : "rig_root",
      children: [...slotNodes("root", [0, 0, 0]), hips],
    },
  ];
}

/**
 * Compiles a `v5` Authoring JSON document (`#RRGGBB`, `mirrorX`, `humanoidRig` + `boneMeshes`, world `at`)
 * OR passes an already-strict `DeclarativeFoundrySpec` through idempotently into a strict `DeclarativeFoundrySpec`.
 */
export function compileAuthoringToStrictSpec(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Asset document must be a JSON object.");
  }
  const doc = clone(input as Record<string, unknown>);
  if (typeof doc.kind === "string") {
    throw new Error(`"${doc.kind}" is not an asset document`);
  }
  let rootNodes: Array<Record<string, unknown>>;
  if (doc.humanoidRig) {
    if (doc.rootNodes) {
      throw new Error("A humanoid authoring asset uses humanoidRig + boneMeshes, not rootNodes");
    }
    rootNodes = expandHumanoid(doc);
  } else {
    if (doc.boneMeshes) {
      throw new Error("boneMeshes requires humanoidRig");
    }
    if (!Array.isArray(doc.rootNodes) || doc.rootNodes.length === 0) {
      throw new Error("rootNodes must be a non-empty array");
    }
    rootNodes = finalizeNodes(
      doc.rootNodes as Array<Record<string, unknown>>,
      "rootNodes",
      null,
    );
  }
  const out: Record<string, unknown> = {};
  for (const k of ["id", "titleEn", "titleId", "category", "tags", "rig", "sockets"]) {
    if (doc[k] !== undefined) out[k] = doc[k];
  }
  out.rootNodes = rootNodes;
  return out;
}

// --- mehan.foundry-patch/v1 ---
function forEachList(
  doc: Record<string, unknown>,
  fn: (list: Array<Record<string, unknown>>) => void,
): void {
  if (Array.isArray(doc.rootNodes)) {
    fn(doc.rootNodes as Array<Record<string, unknown>>);
  }
  const bm = (doc.boneMeshes ?? {}) as Record<string, Array<Record<string, unknown>>>;
  for (const list of Object.values(bm)) {
    if (Array.isArray(list)) fn(list);
  }
}

function findAndReplace(
  list: Array<Record<string, unknown>>,
  name: string,
  replacer: (arr: Array<Record<string, unknown>>, idx: number) => void,
): boolean {
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]!;
    if (item.name === name) {
      replacer(list, i);
      return true;
    }
    if (
      Array.isArray(item.children) &&
      findAndReplace(item.children as Array<Record<string, unknown>>, name, replacer)
    ) {
      return true;
    }
  }
  return false;
}

function findNode(
  list: Array<Record<string, unknown>>,
  name: string,
): Record<string, unknown> | null {
  for (const n of list) {
    if (n.name === name) return n;
    const hit = Array.isArray(n.children)
      ? findNode(n.children as Array<Record<string, unknown>>, name)
      : null;
    if (hit) return hit;
  }
  return null;
}

function normalizeIdMatch(a: string, b: string): boolean {
  if (a === b) return true;
  return a.trim().toLowerCase().replace(/^bank-/, "") === b.trim().toLowerCase().replace(/^bank-/, "");
}

export function applyFoundryPatch(
  asset: Record<string, unknown>,
  rawPatch: unknown,
): Record<string, unknown> {
  if (!rawPatch || typeof rawPatch !== "object") {
    throw new Error("Invalid patch payload.");
  }
  const patch = rawPatch as FoundryPatchV1;
  if (patch.kind !== "mehan.foundry-patch/v1") {
    throw new Error('patch.kind must be "mehan.foundry-patch/v1"');
  }
  const assetId = String(asset.id ?? "");
  if (!normalizeIdMatch(String(patch.targetAssetId ?? ""), assetId)) {
    throw new Error(
      `patch targets "${patch.targetAssetId}" but the loaded asset is "${assetId}"`,
    );
  }

  const doc = clone(asset);
  const generated = new Set<string>();
  try {
    const strict = compileAuthoringToStrictSpec(asset);
    const walk = (l: Array<Record<string, unknown>>) =>
      l.forEach((n) => {
        if (typeof n.name === "string") generated.add(n.name);
        if (Array.isArray(n.children)) walk(n.children as Array<Record<string, unknown>>);
      });
    walk(strict.rootNodes as Array<Record<string, unknown>>);
  } catch {
    // Ignore: patch may be repairing an invalid asset
  }

  const existsInAuthoring = (name: string): boolean => {
    let hit = false;
    forEachList(doc, (l) => {
      if (findNode(l, name)) hit = true;
    });
    return hit;
  };
  const guard = (name: string): void => {
    if (!existsInAuthoring(name) && generated.has(name)) {
      throw new Error(
        `"${name}" is generated (mirror or rig pivot); patch its source node instead (e.g. the _l twin)`,
      );
    }
  };

  for (const [k, v] of Object.entries(patch.setFields ?? {})) {
    if (["rootNodes", "boneMeshes", "humanoidRig", "kind"].includes(k)) {
      throw new Error(`setFields cannot change "${k}"`);
    }
    doc[k] = v;
  }
  if (patch.setRig) {
    if (!doc.humanoidRig) throw new Error("setRig needs a humanoid authoring asset");
    doc.humanoidRig = {
      ...(doc.humanoidRig as Record<string, unknown>),
      ...patch.setRig,
    };
  }
  if (patch.setBones) {
    if (!doc.humanoidRig) throw new Error("setBones needs a humanoid authoring asset");
    doc.boneMeshes = {
      ...((doc.boneMeshes as Record<string, unknown>) ?? {}),
      ...patch.setBones,
    };
  }
  for (const name of patch.deleteNodes ?? []) {
    guard(name);
    let done = false;
    forEachList(doc, (l) => {
      if (!done) done = findAndReplace(l, name, (list, i) => list.splice(i, 1));
    });
    if (!done) throw new Error(`deleteNodes: "${name}" not found`);
  }
  for (const [parentKey, nodes] of Object.entries(patch.upsertNodes ?? {})) {
    for (const node of nodes) {
      const nodeName = String(node.name ?? "");
      guard(nodeName);
      let done = false;
      forEachList(doc, (l) => {
        if (!done) {
          done = findAndReplace(l, nodeName, (list, i) => {
            list[i] = clone(node);
          });
        }
      });
      if (done) continue;
      if (parentKey === "root") {
        if (!Array.isArray(doc.rootNodes)) {
          throw new Error(
            'upsertNodes "root" needs a rootNodes asset (humanoids use "bone:<joint id>")',
          );
        }
        (doc.rootNodes as Array<Record<string, unknown>>).push(clone(node));
      } else if (parentKey.startsWith("bone:")) {
        if (!doc.humanoidRig) {
          throw new Error(`"${parentKey}" needs a humanoid authoring asset`);
        }
        const slot = parentKey.slice(5);
        const bm = ((doc.boneMeshes as Record<string, Array<Record<string, unknown>>>) ?? {});
        doc.boneMeshes = bm;
        bm[slot] = bm[slot] ?? [];
        bm[slot]!.push(clone(node));
      } else {
        guard(parentKey);
        let parent: Record<string, unknown> | null = null;
        forEachList(doc, (l) => {
          parent = parent ?? findNode(l, parentKey);
        });
        if (!parent) throw new Error(`upsertNodes: parent "${parentKey}" not found`);
        const pObj = parent as Record<string, unknown>;
        const kids = (Array.isArray(pObj.children) ? pObj.children : []) as Array<
          Record<string, unknown>
        >;
        pObj.children = kids;
        kids.push(clone(node));
      }
    }
  }
  compileAuthoringToStrictSpec(doc);
  return doc;
}

/**
 * Shifts an Authoring or Strict JSON document vertically by `dy = -minY` so its resting lowest vertex lands at `Y = 0.0000`.
 */
export function autoSnapAuthoringToGround(
  authoring: Record<string, unknown>,
  minY: number,
): Record<string, unknown> {
  const dy = r6(-minY);
  if (Math.abs(dy) < 1e-6) return clone(authoring);
  const doc = clone(authoring);

  const shiftVecY = (arr: unknown): unknown => {
    if (!Array.isArray(arr) || arr.length < 2) return arr;
    const copy = [...arr];
    if (typeof copy[1] === "number") {
      copy[1] = r6(copy[1] + dy);
    }
    return copy;
  };

  if (doc.humanoidRig && typeof doc.humanoidRig === "object") {
    const rig = doc.humanoidRig as Record<string, unknown>;
    for (const k of [
      "hips",
      "spine",
      "neck",
      "head",
      "shoulder",
      "elbow",
      "wrist",
      "hip",
      "knee",
      "ankle",
      "jaw",
    ]) {
      if (Array.isArray(rig[k])) {
        rig[k] = shiftVecY(rig[k]);
      }
    }
    if (rig.sockets && typeof rig.sockets === "object") {
      const socks = rig.sockets as Record<string, unknown>;
      for (const sk of Object.keys(socks)) {
        if (Array.isArray(socks[sk])) {
          socks[sk] = shiftVecY(socks[sk]);
        }
      }
    }
    const bm = (doc.boneMeshes ?? {}) as Record<string, Array<Record<string, unknown>>>;
    for (const [slot, list] of Object.entries(bm)) {
      if (!Array.isArray(list)) continue;
      for (const node of list) {
        if (Array.isArray(node.at)) {
          node.at = shiftVecY(node.at);
        } else if (slot === "root") {
          const cur = (Array.isArray(node.translation) ? node.translation : [0, 0, 0]) as [
            number,
            number,
            number,
          ];
          node.translation = [cur[0], r6(cur[1] + dy), cur[2]];
        }
      }
    }
    return doc;
  }

  if (Array.isArray(doc.rootNodes)) {
    for (const rn of doc.rootNodes as Array<Record<string, unknown>>) {
      const cur = (Array.isArray(rn.translation) ? rn.translation : [0, 0, 0]) as [
        number,
        number,
        number,
      ];
      rn.translation = [cur[0], r6(cur[1] + dy), cur[2]];
    }
  }
  return doc;
}

/**
 * Formats the exact `JOINT TABLE` text block expected by `v5.0` Prompt 5 (Motion Director).
 */
export function formatJointTableForPrompt5(
  strictSpec: Pick<DeclarativeFoundrySpec, "id" | "rig" | "rootNodes">,
  restHeightM: number,
): string {
  const rigKind = strictSpec.rig?.kind ?? "mechanism";
  const lines: string[] = [
    `ASSET: ${strictSpec.id} (rig kind ${rigKind}, rest height H = ${Number(restHeightM.toFixed(3))})`,
  ];
  const joints: Array<NonNullable<DeclarativeFoundryNode["joint"]>> = [];
  const partNames: string[] = [];

  const walk = (nodes: readonly DeclarativeFoundryNode[]) => {
    for (const n of nodes) {
      partNames.push(n.name);
      if (n.joint) joints.push(n.joint);
      if (n.children) walk(n.children);
    }
  };
  walk(strictSpec.rootNodes);

  for (const j of joints) {
    lines.push(
      `- ${j.id}: ${j.type}, axis [${j.axis.map((v) => Number(v.toFixed(4))).join(", ")}], min ${Number(j.min.toFixed(4))}, max ${Number(j.max.toFixed(4))}`,
    );
  }
  if (joints.length === 0) {
    lines.push("- (no articulated joints — use universal root tracks or part: targets)");
  }
  lines.push(`PART TARGETS: ${partNames.slice(0, 48).join(", ")}`);
  return lines.join("\n");
}

/**
 * Generates `mehan.migration-table/v1` from a Strict `DeclarativeFoundrySpec` in rest pose
 * (`Prompt 3 Mode B` for migrating legacy pre-v5 assets to `mehan-rig/v1` without re-sculpting).
 */
export function buildMigrationTableFromStrictSpec(
  strictSpec: Pick<DeclarativeFoundrySpec, "id" | "rig" | "rootNodes">,
): {
  kind: "mehan.migration-table/v1";
  assetId: string;
  rigKind: string;
  warnings: string[];
  joints: Array<{
    id: string;
    type: "revolute" | "prismatic";
    axis: [number, number, number];
    min: number;
    max: number;
    initial: number;
    at: [number, number, number];
  }>;
  meshes: Array<{
    name: string;
    parentJoint: string | null;
    at: [number, number, number];
    rotationDeg: [number, number, number];
    scale: [number, number, number];
    shape: DeclarativeFoundryNode["shape"];
    material: DeclarativeFoundryNode["material"];
  }>;
} {
  const warnings: string[] = [];
  const joints: Array<{
    id: string;
    type: "revolute" | "prismatic";
    axis: [number, number, number];
    min: number;
    max: number;
    initial: number;
    at: [number, number, number];
  }> = [];
  const meshes: Array<{
    name: string;
    parentJoint: string | null;
    at: [number, number, number];
    rotationDeg: [number, number, number];
    scale: [number, number, number];
    shape: DeclarativeFoundryNode["shape"];
    material: DeclarativeFoundryNode["material"];
  }> = [];

  const round4 = (v: number) => Number(v.toFixed(4));
  const round2 = (v: number) => Number(v.toFixed(2));

  const walk = (
    nodes: readonly DeclarativeFoundryNode[],
    parentMat: THREE.Matrix4,
    nearestJoint: string | null,
    ancestorNonUnitScale: boolean,
  ) => {
    for (const n of nodes) {
      const t = n.translation ?? [0, 0, 0];
      const rDeg = n.rotationDeg ?? [0, 0, 0];
      const s = n.scale ?? [1, 1, 1];
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rDeg[0] * Math.PI) / 180, (rDeg[1] * Math.PI) / 180, (rDeg[2] * Math.PI) / 180, "XYZ"),
      );
      const localMat = new THREE.Matrix4().compose(
        new THREE.Vector3(...t),
        q,
        new THREE.Vector3(...s),
      );
      if (n.joint?.initial) {
        const al = Math.hypot(...n.joint.axis) || 1;
        const ax = new THREE.Vector3(
          n.joint.axis[0] / al,
          n.joint.axis[1] / al,
          n.joint.axis[2] / al,
        );
        if (n.joint.type === "prismatic") {
          localMat.multiply(
            new THREE.Matrix4().makeTranslation(
              ax.x * n.joint.initial,
              ax.y * n.joint.initial,
              ax.z * n.joint.initial,
            ),
          );
        } else {
          localMat.multiply(new THREE.Matrix4().makeRotationAxis(ax, n.joint.initial));
        }
      }
      const worldMat = parentMat.clone().multiply(localMat);
      const pos = new THREE.Vector3();
      const rotQ = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      worldMat.decompose(pos, rotQ, scl);
      const euler = new THREE.Euler().setFromQuaternion(rotQ, "XYZ");
      const hasNonUnit =
        ancestorNonUnitScale ||
        Math.abs(s[0] - 1) > 1e-6 ||
        Math.abs(s[1] - 1) > 1e-6 ||
        Math.abs(s[2] - 1) > 1e-6;

      if (ancestorNonUnitScale && (n.shape || n.joint)) {
        warnings.push(`Node '${n.name}' inherits non-unit scale from an ancestor.`);
      }

      if (n.joint) {
        joints.push({
          id: n.joint.id,
          type: n.joint.type,
          axis: n.joint.axis,
          min: n.joint.min,
          max: n.joint.max,
          initial: n.joint.initial ?? 0,
          at: [round4(pos.x), round4(pos.y), round4(pos.z)],
        });
      }
      if (n.shape) {
        meshes.push({
          name: n.name,
          parentJoint: n.joint ? n.joint.id : nearestJoint,
          at: [round4(pos.x), round4(pos.y), round4(pos.z)],
          rotationDeg: [
            round2((euler.x * 180) / Math.PI),
            round2((euler.y * 180) / Math.PI),
            round2((euler.z * 180) / Math.PI),
          ],
          scale: [round4(scl.x), round4(scl.y), round4(scl.z)],
          shape: n.shape,
          material: n.material,
        });
      }
      if (n.children?.length) {
        walk(n.children, worldMat, n.joint ? n.joint.id : nearestJoint, hasNonUnit);
      }
    }
  };

  walk(strictSpec.rootNodes, new THREE.Matrix4(), null, false);

  return {
    kind: "mehan.migration-table/v1",
    assetId: strictSpec.id,
    rigKind: strictSpec.rig?.kind ?? "legacy",
    warnings,
    joints,
    meshes,
  };
}
