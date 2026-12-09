import { z } from "zod";

export const MECHANISM_ROLE_SUFFIXES = [
  "hinge",
  "slide",
  "press",
  "spin",
  "yaw",
  "pitch",
  "roll",
  "steer",
  "flex",
] as const;

export const MechanismRoleSuffixSchema = z.enum(MECHANISM_ROLE_SUFFIXES);
export type MechanismRoleSuffix = z.infer<typeof MechanismRoleSuffixSchema>;

export const HUMANOID_RESERVED_JOINT_IDS = [
  "hips_height",
  "spine_pitch",
  "spine_twist",
  "neck_yaw",
  "head_pitch",
  "jaw_open",
  "shoulder_l_pitch",
  "shoulder_l_abduct",
  "elbow_l_bend",
  "wrist_l_bend",
  "shoulder_r_pitch",
  "shoulder_r_abduct",
  "elbow_r_bend",
  "wrist_r_bend",
  "hip_l_pitch",
  "hip_l_abduct",
  "knee_l_bend",
  "ankle_l_pitch",
  "hip_r_pitch",
  "hip_r_abduct",
  "knee_r_bend",
  "ankle_r_pitch",
] as const;

export const HumanoidReservedJointIdSchema = z.enum(HUMANOID_RESERVED_JOINT_IDS);
export type HumanoidReservedJointId = z.infer<typeof HumanoidReservedJointIdSchema>;

export const HUMANOID_RESERVED_JOINT_SET: ReadonlySet<string> = new Set(
  HUMANOID_RESERVED_JOINT_IDS,
);

export function extractMechanismRoleSuffix(jointId: string): MechanismRoleSuffix | null {
  if (HUMANOID_RESERVED_JOINT_SET.has(jointId)) return null;
  for (const role of MECHANISM_ROLE_SUFFIXES) {
    if (jointId.endsWith(`_${role}`)) {
      return role;
    }
  }
  return null;
}

export const FoundryRigKindSchema = z.enum(["static", "mechanism", "humanoid"]);
export type FoundryRigKind = z.infer<typeof FoundryRigKindSchema>;

export const FoundryRigContractSchema = z.object({
  contract: z.literal("mehan-rig/v1").default("mehan-rig/v1"),
  kind: FoundryRigKindSchema,
  roles: z.record(z.string(), z.string()).optional(),
});
export type FoundryRigContract = z.infer<typeof FoundryRigContractSchema>;

export const MOTION_EASES = [
  "linear",
  "easeIn",
  "easeOut",
  "easeInOut",
  "easeOutBack",
  "spring",
  "bounce",
  "step",
] as const;

export const MotionEaseSchema = z.enum(MOTION_EASES);
export type MotionEase = z.infer<typeof MotionEaseSchema>;

export const MOTION_SCOPES = ["universal", "role", "humanoid", "asset"] as const;
export const MotionScopeSchema = z.enum(MOTION_SCOPES);
export type MotionScope = z.infer<typeof MotionScopeSchema>;

export const MOTION_INTENTS = [
  "entrance",
  "idle_loop",
  "action",
  "reaction",
  "gesture",
  "locomotion",
  "exit",
] as const;
export const MotionIntentSchema = z.enum(MOTION_INTENTS);
export type MotionIntent = z.infer<typeof MotionIntentSchema>;

export const MOTION_CHANNELS = ["translate", "rotateDeg", "scale", "value", "norm"] as const;
export const MotionChannelSchema = z.enum(MOTION_CHANNELS);
export type MotionChannel = z.infer<typeof MotionChannelSchema>;

export const MotionUnitSchema = z.enum(["m", "h"]);
export type MotionUnit = z.infer<typeof MotionUnitSchema>;

export const MotionVec3ValueSchema = z.tuple([z.number(), z.number(), z.number()]);

export const MotionKeyTupleSchema = z.tuple([
  z.number().nonnegative(),
  z.union([z.number(), MotionVec3ValueSchema]),
  MotionEaseSchema,
]);
export type MotionKeyTuple = z.infer<typeof MotionKeyTupleSchema>;

export const MotionTrackSchema = z.object({
  target: z.string().min(1),
  channel: MotionChannelSchema,
  unit: MotionUnitSchema.optional(),
  keys: z.array(MotionKeyTupleSchema).min(2),
});
export type MotionTrackSpec = z.infer<typeof MotionTrackSchema>;

export const MotionRequiresSchema = z.object({
  roles: z.array(MechanismRoleSuffixSchema).optional(),
  rig: z.literal("humanoid").optional(),
  assetId: z.string().min(1).optional(),
});
export type MotionRequires = z.infer<typeof MotionRequiresSchema>;

const KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function vecEquals(a: readonly number[], b: readonly number[], eps = 1e-6): boolean {
  return (
    a.length === b.length &&
    a.every((v, idx) => Math.abs(v - (b[idx] ?? 0)) <= eps)
  );
}

export const MotionClipBaseSchema = z.object({
  id: z.string().regex(KEBAB_ID_RE, "Motion clip id must be kebab-case"),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  scope: MotionScopeSchema,
  requires: MotionRequiresSchema.default({}),
  intent: MotionIntentSchema,
  tags: z.array(z.string().min(1)).min(1).max(16).default(["motion"]),
  durationSec: z.number().min(0.2).max(12),
  loop: z.boolean().default(false),
  entrance: z.boolean().optional(),
  notesEn: z.string().optional(),
  tracks: z.array(MotionTrackSchema).min(1),
});

function validateMotionClipRules(
  clip: z.infer<typeof MotionClipBaseSchema>,
  ctx: z.RefinementCtx,
  pathPrefix: readonly (string | number)[] = [],
): void {
  const pushIssue = (relPath: readonly (string | number)[], message: string) => {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...pathPrefix, ...relPath],
      message,
    });
  };

  if (clip.loop && clip.intent !== "idle_loop" && clip.intent !== "locomotion") {
    pushIssue(["loop"], "loop: true is only permitted on 'idle_loop' or 'locomotion' clips.");
  }
  if (clip.entrance && clip.intent !== "entrance") {
    pushIssue(["entrance"], "entrance: true is only permitted when intent is 'entrance'.");
  }

  const reqKeys = Object.entries(clip.requires).filter(([, v]) => v !== undefined);
  if (clip.scope === "universal") {
    if (reqKeys.length > 0) {
      pushIssue(["requires"], "Universal clips must use an empty requires object {}.");
    }
  } else if (clip.scope === "role") {
    if (!clip.requires.roles || clip.requires.roles.length === 0 || clip.requires.rig || clip.requires.assetId) {
      pushIssue(["requires"], "Role-scoped clips require { roles: [...] } only.");
    }
  } else if (clip.scope === "humanoid") {
    if (clip.requires.rig !== "humanoid" || clip.requires.roles || clip.requires.assetId) {
      pushIssue(["requires"], "Humanoid clips require { rig: 'humanoid' } only.");
    }
  } else if (clip.scope === "asset") {
    if (!clip.requires.assetId || clip.requires.roles || clip.requires.rig) {
      pushIssue(["requires"], "Asset-scoped clips require { assetId: '<id>' } only.");
    }
  }

  for (let tIdx = 0; tIdx < clip.tracks.length; tIdx += 1) {
    const tr = clip.tracks[tIdx]!;
    const isRoot = tr.target === "root";
    const isJoint = tr.target.startsWith("joint:");
    const isRole = tr.target.startsWith("role:");
    const isPart = tr.target.startsWith("part:");

    if (!isRoot && !isJoint && !isRole && !isPart) {
      pushIssue(
        ["tracks", tIdx, "target"],
        `Invalid track target '${tr.target}' (expected root, joint:<id>, role:<r>, or part:<name>).`,
      );
      continue;
    }

    if (clip.scope === "universal" && !isRoot) {
      pushIssue(["tracks", tIdx, "target"], "Universal clips may only target 'root'.");
    }
    if (clip.scope === "role" && !isRoot && !isRole) {
      pushIssue(["tracks", tIdx, "target"], "Role clips may only target 'role:<r>' or 'root'.");
    }
    if (clip.scope === "humanoid" && !isRoot && !isJoint) {
      pushIssue(["tracks", tIdx, "target"], "Humanoid clips may only target 'joint:<id>' or 'root'.");
    }
    if (isPart && clip.scope !== "asset") {
      pushIssue(["tracks", tIdx, "target"], "'part:<name>' targets are only allowed in 'asset' scope.");
    }

    if (isRole) {
      const roleName = tr.target.slice(5) as MechanismRoleSuffix;
      if (!MECHANISM_ROLE_SUFFIXES.includes(roleName)) {
        pushIssue(["tracks", tIdx, "target"], `Unknown mechanism role '${roleName}'.`);
      } else if (clip.scope === "role" && !(clip.requires.roles ?? []).includes(roleName)) {
        pushIssue(
          ["tracks", tIdx, "target"],
          `Role '${roleName}' must be declared in requires.roles.`,
        );
      }
    }

    if (isJoint && clip.scope === "humanoid") {
      const jId = tr.target.slice(6);
      if (!HUMANOID_RESERVED_JOINT_SET.has(jId)) {
        pushIssue(
          ["tracks", tIdx, "target"],
          `'${jId}' is not a reserved mehan-rig/v1 humanoid joint id.`,
        );
      }
    }

    const vecChannel =
      tr.channel === "translate" || tr.channel === "rotateDeg" || tr.channel === "scale";
    const numChannel = tr.channel === "value" || tr.channel === "norm";

    if ((isRoot || isPart) && !vecChannel) {
      pushIssue(
        ["tracks", tIdx, "channel"],
        "root/part tracks must use channel 'translate', 'rotateDeg', or 'scale'.",
      );
    }
    if ((isJoint || isRole) && !numChannel) {
      pushIssue(
        ["tracks", tIdx, "channel"],
        "joint/role tracks must use channel 'value' or 'norm'.",
      );
    }
    if (isJoint && clip.scope === "humanoid" && tr.channel !== "value") {
      pushIssue(["tracks", tIdx, "channel"], "Humanoid joint tracks must use channel 'value'.");
    }

    if (tr.unit !== undefined) {
      const okUnit =
        tr.channel === "translate" ||
        (tr.channel === "value" &&
          (tr.target === "joint:hips_height" || clip.scope === "asset" || isRole));
      if (!okUnit) {
        pushIssue(
          ["tracks", tIdx, "unit"],
          "unit ('m' | 'h') is only valid on 'translate' or prismatic 'value' tracks.",
        );
      }
    }

    if (tr.keys[0]![0] !== 0) {
      pushIssue(["tracks", tIdx, "keys", 0], "First keyframe must start at t = 0.");
    }

    let prevT = -1;
    const roleForNorm: MechanismRoleSuffix | null = isRole
      ? (tr.target.slice(5) as MechanismRoleSuffix)
      : isJoint
        ? extractMechanismRoleSuffix(tr.target.slice(6))
        : null;

    if (tr.channel === "norm" && isJoint && !roleForNorm) {
      pushIssue(
        ["tracks", tIdx, "channel"],
        "Channel 'norm' on 'joint:<id>' requires a role-suffixed mechanism joint id.",
      );
    }

    for (let kIdx = 0; kIdx < tr.keys.length; kIdx += 1) {
      const [kt, kv] = tr.keys[kIdx]!;
      if (!(kt > prevT)) {
        pushIssue(
          ["tracks", tIdx, "keys", kIdx],
          "Keyframe timestamps must strictly increase.",
        );
      }
      prevT = kt;
      if (kt > clip.durationSec + 1e-9) {
        pushIssue(
          ["tracks", tIdx, "keys", kIdx],
          `Keyframe t=${kt} exceeds clip durationSec=${clip.durationSec}.`,
        );
      }
      if (vecChannel) {
        if (!Array.isArray(kv) || kv.length !== 3) {
          pushIssue(
            ["tracks", tIdx, "keys", kIdx],
            `Channel '${tr.channel}' requires a [x, y, z] vector value.`,
          );
        } else if (tr.channel === "scale" && kv.some((c) => c <= 0)) {
          pushIssue(["tracks", tIdx, "keys", kIdx], "Scale components must be strictly > 0.");
        }
      } else if (numChannel) {
        if (typeof kv !== "number") {
          pushIssue(
            ["tracks", tIdx, "keys", kIdx],
            `Channel '${tr.channel}' requires a numeric value.`,
          );
        } else if (tr.channel === "norm" && roleForNorm) {
          const lo =
            roleForNorm === "hinge" || roleForNorm === "slide" || roleForNorm === "press"
              ? 0
              : -1;
          if (kv < lo - 1e-6 || kv > 1 + 1e-6) {
            pushIssue(
              ["tracks", tIdx, "keys", kIdx],
              `Normalized value ${kv} is outside [${lo}, 1] for role '${roleForNorm}'.`,
            );
          }
        }
      }
    }

    const firstVal = tr.keys[0]![1];
    const lastVal = tr.keys[tr.keys.length - 1]![1];
    if (clip.loop) {
      let loopMatches = false;
      if (typeof firstVal === "number" && typeof lastVal === "number") {
        const isSpinWrap =
          tr.channel === "norm" &&
          (tr.target === "role:spin" || roleForNorm === "spin") &&
          Math.abs(Math.round(lastVal - firstVal) - (lastVal - firstVal)) <= 1e-6;
        loopMatches = Math.abs(firstVal - lastVal) <= 1e-6 || isSpinWrap;
      } else if (Array.isArray(firstVal) && Array.isArray(lastVal)) {
        const isRotWrap =
          tr.channel === "rotateDeg" &&
          firstVal.every((x, i) => {
            const turns = ((lastVal[i] ?? 0) - x) / 360;
            return Math.abs(Math.round(turns) - turns) <= 1e-6;
          });
        loopMatches = vecEquals(firstVal, lastVal) || isRotWrap;
      }
      if (!loopMatches) {
        pushIssue(
          ["tracks", tIdx, "keys"],
          "Looping tracks must begin and end at identical values (or whole spin/360° turns).",
        );
      }
    } else if (isRoot && Array.isArray(firstVal) && Array.isArray(lastVal)) {
      const restVec: [number, number, number] =
        tr.channel === "scale" ? [1, 1, 1] : [0, 0, 0];
      if (clip.intent !== "entrance" && !vecEquals(firstVal, restVec)) {
        pushIssue(
          ["tracks", tIdx, "keys", 0],
          "Non-entrance root tracks must start at rest ([0,0,0] or [1,1,1]).",
        );
      }
      const rotWrapEnd =
        tr.channel === "rotateDeg" &&
        lastVal.every((x) => Math.abs(Math.round(x / 360) - x / 360) <= 1e-6);
      if (clip.intent !== "exit" && !vecEquals(lastVal, restVec) && !rotWrapEnd) {
        pushIssue(
          ["tracks", tIdx, "keys", tr.keys.length - 1],
          "Non-exit root tracks must return to rest ([0,0,0] or [1,1,1]).",
        );
      }
    }
  }
}

export const MotionClipSpecSchema = MotionClipBaseSchema.superRefine((clip, ctx) => {
  validateMotionClipRules(clip, ctx);
});
export type MotionClipSpec = z.infer<typeof MotionClipSpecSchema>;

export const MotionLibraryV1BaseSchema = z.object({
  kind: z.literal("mehan.motion-library/v1"),
  id: z.string().regex(KEBAB_ID_RE, "Motion library id must be kebab-case"),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  clips: z.array(MotionClipBaseSchema).min(1),
});

export const MotionLibraryV1Schema = MotionLibraryV1BaseSchema.superRefine((lib, ctx) => {
  const seen = new Set<string>();
  for (let i = 0; i < lib.clips.length; i += 1) {
    const clip = lib.clips[i]!;
    if (seen.has(clip.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clips", i, "id"],
        message: `Duplicate clip id '${clip.id}' in motion library '${lib.id}'.`,
      });
    }
    seen.add(clip.id);
    validateMotionClipRules(clip, ctx, ["clips", i]);
  }
});

export type MotionLibraryV1 = z.infer<typeof MotionLibraryV1Schema>;
