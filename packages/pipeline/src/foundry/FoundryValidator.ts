import {
  extractMechanismRoleSuffix,
  HUMANOID_RESERVED_JOINT_SET,
} from "@mehan-studio/schema";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  type DeclarativeFoundryNode,
  type DeclarativeFoundrySpec,
  DeclarativeFoundrySpecSchema,
} from "./CustomAssetFoundry.js";

export interface FoundryValidationReport {
  ok: boolean;
  contractCompliant: boolean;
  rigKind: "static" | "mechanism" | "humanoid" | "legacy";
  nodeCount: number;
  jointCount: number;
  triangleCount: number;
  triangleBudget: number;
  restMinY: number;
  restDimensions: [number, number, number];
  errors: string[];
  warnings: string[];
}

const HUMANOID_TABLE: Record<
  string,
  {
    type: "revolute" | "prismatic";
    axis: [number, number, number];
    min?: number;
    max?: number;
    required: boolean;
    parents: string[];
  }
> = {
  hips_height: { type: "prismatic", axis: [0, 1, 0], required: true, parents: [] },
  spine_pitch: {
    type: "revolute",
    axis: [1, 0, 0],
    min: -0.35,
    max: 0.9,
    required: true,
    parents: ["hips_height"],
  },
  spine_twist: {
    type: "revolute",
    axis: [0, 1, 0],
    min: -0.8,
    max: 0.8,
    required: true,
    parents: ["spine_pitch"],
  },
  neck_yaw: {
    type: "revolute",
    axis: [0, 1, 0],
    min: -1.2,
    max: 1.2,
    required: true,
    parents: ["spine_twist"],
  },
  head_pitch: {
    type: "revolute",
    axis: [1, 0, 0],
    min: -0.5,
    max: 0.6,
    required: true,
    parents: ["neck_yaw"],
  },
  jaw_open: {
    type: "revolute",
    axis: [1, 0, 0],
    min: 0,
    max: 0.35,
    required: false,
    parents: ["head_pitch"],
  },
  shoulder_l_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -1.25,
    max: 3.1,
    required: true,
    parents: ["spine_twist"],
  },
  shoulder_l_abduct: {
    type: "revolute",
    axis: [0, 0, 1],
    min: -0.72,
    max: 2.8,
    required: true,
    parents: ["shoulder_l_pitch"],
  },
  elbow_l_bend: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: 0,
    max: 2.65,
    required: true,
    parents: ["shoulder_l_abduct"],
  },
  wrist_l_bend: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -1.0,
    max: 1.0,
    required: false,
    parents: ["elbow_l_bend"],
  },
  shoulder_r_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -1.25,
    max: 3.1,
    required: true,
    parents: ["spine_twist"],
  },
  shoulder_r_abduct: {
    type: "revolute",
    axis: [0, 0, -1],
    min: -0.72,
    max: 2.8,
    required: true,
    parents: ["shoulder_r_pitch"],
  },
  elbow_r_bend: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: 0,
    max: 2.65,
    required: true,
    parents: ["shoulder_r_abduct"],
  },
  wrist_r_bend: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -1.0,
    max: 1.0,
    required: false,
    parents: ["elbow_r_bend"],
  },
  hip_l_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -0.95,
    max: 2.0,
    required: true,
    parents: ["hips_height"],
  },
  hip_l_abduct: {
    type: "revolute",
    axis: [0, 0, 1],
    min: -0.35,
    max: 0.95,
    required: false,
    parents: ["hip_l_pitch"],
  },
  knee_l_bend: {
    type: "revolute",
    axis: [1, 0, 0],
    min: 0,
    max: 2.4,
    required: true,
    parents: ["hip_l_abduct", "hip_l_pitch"],
  },
  ankle_l_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -0.7,
    max: 0.5,
    required: true,
    parents: ["knee_l_bend"],
  },
  hip_r_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -0.95,
    max: 2.0,
    required: true,
    parents: ["hips_height"],
  },
  hip_r_abduct: {
    type: "revolute",
    axis: [0, 0, -1],
    min: -0.35,
    max: 0.95,
    required: false,
    parents: ["hip_r_pitch"],
  },
  knee_r_bend: {
    type: "revolute",
    axis: [1, 0, 0],
    min: 0,
    max: 2.4,
    required: true,
    parents: ["hip_r_abduct", "hip_r_pitch"],
  },
  ankle_r_pitch: {
    type: "revolute",
    axis: [-1, 0, 0],
    min: -0.7,
    max: 0.5,
    required: true,
    parents: ["knee_r_bend"],
  },
};

export function computeExactShapeTriangles(
  shape: NonNullable<DeclarativeFoundryNode["shape"]>,
): number {
  switch (shape.kind) {
    case "box":
      return 12;
    case "rounded_box": {
      const s = shape.segments ?? 2;
      return 12 * (2 * s + 1) * (2 * s + 1);
    }
    case "cylinder": {
      const r = shape.radialSegments ?? 20;
      const isCone = shape.radiusTop === 0 || shape.radiusBottom === 0;
      return isCone ? 2 * r : 4 * r;
    }
    case "sphere": {
      const s = shape.segments ?? 20;
      return 2 * s * (s - 1);
    }
    case "torus":
      return 784;
  }
}

function buildTempGeo(
  shape: NonNullable<DeclarativeFoundryNode["shape"]>,
): THREE.BufferGeometry {
  switch (shape.kind) {
    case "box":
      return new THREE.BoxGeometry(shape.size[0], shape.size[1], shape.size[2]);
    case "rounded_box":
      return new RoundedBoxGeometry(
        shape.size[0],
        shape.size[1],
        shape.size[2],
        shape.segments ?? 2,
        shape.radius ?? 0.015,
      );
    case "cylinder":
      return new THREE.CylinderGeometry(
        shape.radiusTop,
        shape.radiusBottom,
        shape.height,
        shape.radialSegments ?? 20,
      );
    case "sphere":
      return new THREE.SphereGeometry(shape.radius, shape.segments ?? 20, shape.segments ?? 20);
    case "torus":
      return new THREE.TorusGeometry(
        shape.radius,
        shape.tube,
        14,
        28,
        ((shape.arcDeg ?? 360) * Math.PI) / 180,
      );
  }
}

/**
 * Runs the `v5.0` Prompt 4 Section 5 validation suite over a compiled `DeclarativeFoundrySpec`,
 * auditing exact Three.js triangle budgets, resting `Y = 0` grounding, non-leaf scale shear,
 * fake metal roles, and `mehan-rig/v1` (`static | mechanism | humanoid`) joint contracts.
 */
export function validateStrictFoundrySpec(rawSpec: unknown): FoundryValidationReport {
  const parsed = DeclarativeFoundrySpecSchema.safeParse(rawSpec);
  if (!parsed.success) {
    return {
      ok: false,
      contractCompliant: false,
      rigKind: "legacy",
      nodeCount: 0,
      jointCount: 0,
      triangleCount: 0,
      triangleBudget: 14000,
      restMinY: 0,
      restDimensions: [0, 0, 0],
      errors: parsed.error.issues.map((iss) => `${iss.path.join(".") || "root"}: ${iss.message}`),
      warnings: [],
    };
  }

  const spec: DeclarativeFoundrySpec = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const contractErrors: string[] = [];

  const rigKind: FoundryValidationReport["rigKind"] = spec.rig?.kind ?? "legacy";
  const triangleBudget = rigKind === "humanoid" ? 22000 : 14000;

  let nodeCount = 0;
  let triangleCount = 0;
  let lightCount = 0;
  const nodeNames = new Set<string>();
  const duplicateNames = new Set<string>();
  const seenJointIds = new Set<string>();
  const jointRecords = new Map<
    string,
    {
      joint: NonNullable<DeclarativeFoundryNode["joint"]>;
      nearestParentJoint: string | null;
      worldPos: [number, number, number];
      nodeName: string;
    }
  >();

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  const vTmp = new THREE.Vector3();

  const walk = (
    nodes: readonly DeclarativeFoundryNode[],
    parentMat: THREE.Matrix4,
    nearestJoint: string | null,
  ) => {
    for (const n of nodes) {
      nodeCount += 1;
      if (nodeNames.has(n.name)) {
        duplicateNames.add(n.name);
      }
      nodeNames.add(n.name);
      if (/^wip_/i.test(n.name)) {
        warnings.push(`Placeholder node '${n.name}' (wip_*) is still present.`);
      }

      const t = n.translation ?? [0, 0, 0];
      const rDeg = n.rotationDeg ?? [0, 0, 0];
      const s = n.scale ?? [1, 1, 1];
      const isUnitScale =
        Math.abs(s[0] - 1) <= 1e-6 &&
        Math.abs(s[1] - 1) <= 1e-6 &&
        Math.abs(s[2] - 1) <= 1e-6;
      const isUniformScale =
        Math.abs(s[0] - s[1]) <= 1e-6 && Math.abs(s[1] - s[2]) <= 1e-6;

      if (!isUniformScale && ((n.children && n.children.length > 0) || n.joint)) {
        contractErrors.push(
          `Node '${n.name}' applies non-uniform scale [${s.join(", ")}] on a non-leaf/joint node (causes child shear).`,
        );
      }

      if (n.shape && !n.material) {
        warnings.push(`Mesh node '${n.name}' defines a shape without an explicit material.`);
      }
      if (n.material?.role === "metal") {
        if (n.material.metallic !== undefined && n.material.metallic < 0.2) {
          warnings.push(
            `Node '${n.name}' uses role 'metal' with metallic=${n.material.metallic} (< 0.2).`,
          );
        }
        if (
          /(rubber|sole|plastic|wood|fabric|cloth|hair|skin|leaf|paper|glass|pupil|eye)/i.test(
            n.name,
          )
        ) {
          warnings.push(`Node '${n.name}' uses role 'metal' on a likely non-metallic surface.`);
        }
      }

      if (n.light) {
        lightCount += 1;
      }

      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (rDeg[0] * Math.PI) / 180,
          (rDeg[1] * Math.PI) / 180,
          (rDeg[2] * Math.PI) / 180,
          "XYZ",
        ),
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
      const worldOrigin = new THREE.Vector3().setFromMatrixPosition(worldMat);

      if (n.joint) {
        if (seenJointIds.has(n.joint.id)) {
          errors.push(`Duplicate joint id '${n.joint.id}'.`);
        }
        seenJointIds.add(n.joint.id);

        if (n.joint.min > n.joint.max) {
          errors.push(`Joint '${n.joint.id}' has min (${n.joint.min}) > max (${n.joint.max}).`);
        }
        if (n.shape) {
          contractErrors.push(
            `Joint '${n.joint.id}' sits on mesh node '${n.name}' instead of an empty pivot group.`,
          );
        }
        if (!isUnitScale) {
          contractErrors.push(`Joint pivot '${n.name}' must have unit scale [1, 1, 1].`);
        }
        if ((n.joint.initial ?? 0) !== 0) {
          contractErrors.push(
            `Joint '${n.joint.id}' has initial=${n.joint.initial} (mehan-rig/v1 requires initial: 0).`,
          );
        }

        jointRecords.set(n.joint.id, {
          joint: n.joint,
          nearestParentJoint: nearestJoint,
          worldPos: [worldOrigin.x, worldOrigin.y, worldOrigin.z],
          nodeName: n.name,
        });
      }

      if (n.shape) {
        triangleCount += computeExactShapeTriangles(n.shape);
        const geo = buildTempGeo(n.shape);
        const posAttr = geo.getAttribute("position");
        for (let i = 0; i < posAttr.count; i += 1) {
          vTmp.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(worldMat);
          if (vTmp.x < minX) minX = vTmp.x;
          if (vTmp.y < minY) minY = vTmp.y;
          if (vTmp.z < minZ) minZ = vTmp.z;
          if (vTmp.x > maxX) maxX = vTmp.x;
          if (vTmp.y > maxY) maxY = vTmp.y;
          if (vTmp.z > maxZ) maxZ = vTmp.z;
        }
        geo.dispose();
      }

      if (n.children?.length) {
        walk(n.children, worldMat, n.joint ? n.joint.id : nearestJoint);
      }
    }
  };

  walk(spec.rootNodes, new THREE.Matrix4(), null);

  if (duplicateNames.size > 0) {
    warnings.push(`Duplicate node names: ${[...duplicateNames].join(", ")}.`);
  }
  if (lightCount > 2) {
    warnings.push(`Asset defines ${lightCount} practical lights (recommended <= 2).`);
  }
  if (triangleCount > triangleBudget) {
    warnings.push(
      `Triangle count (${triangleCount.toLocaleString()}) exceeds ${rigKind} budget (${triangleBudget.toLocaleString()}).`,
    );
  }

  const restMinY = Number.isFinite(minY) ? Number(minY.toFixed(5)) : 0;
  if (Number.isFinite(minY) && Math.abs(minY) > 0.0005) {
    warnings.push(
      `Resting lowest vertex is at Y = ${restMinY} m (Studio auto-snaps to 0, or click Auto-Snap Y=0 to bake into Authoring JSON).`,
    );
  }

  // Rig contract validation when `spec.rig` is declared
  if (!spec.rig) {
    warnings.push(
      "No 'rig' contract declared (legacy asset; add rig: { contract: 'mehan-rig/v1', kind: ... } for role/humanoid motion clips).",
    );
  } else {
    if (rigKind === "static" && jointRecords.size > 0) {
      contractErrors.push("rig.kind is 'static' but the asset defines articulated joints.");
    }
    if ((rigKind === "mechanism" || rigKind === "humanoid") && jointRecords.size === 0) {
      contractErrors.push(`rig.kind is '${rigKind}' but the asset has 0 joints.`);
    }

    const auditMechanismJoint = (j: NonNullable<DeclarativeFoundryNode["joint"]>) => {
      if (HUMANOID_RESERVED_JOINT_SET.has(j.id)) {
        contractErrors.push(
          `Mechanism joint '${j.id}' uses a reserved humanoid joint id on a non-humanoid asset.`,
        );
        return;
      }
      const role = extractMechanismRoleSuffix(j.id);
      if (!role) {
        contractErrors.push(
          `Mechanism joint '${j.id}' must end with a role suffix (_hinge, _slide, _press, _spin, _yaw, _pitch, _roll, _steer, _flex).`,
        );
        return;
      }
      const expectedType = role === "slide" || role === "press" ? "prismatic" : "revolute";
      if (j.type !== expectedType) {
        contractErrors.push(
          `Joint '${j.id}' (role '${role}') must use type '${expectedType}', got '${j.type}'.`,
        );
      }
      if (role === "hinge" || role === "slide" || role === "press") {
        if (Math.abs(j.min) > 1e-6 || !(j.max > 0)) {
          contractErrors.push(
            `Joint '${j.id}' (${role}) requires min = 0 and max > 0 (got [${j.min}, ${j.max}]).`,
          );
        }
      } else if (role === "spin") {
        if (Math.abs(j.min + 6.2832) > 0.01 || Math.abs(j.max - 6.2832) > 0.01) {
          contractErrors.push(
            `Joint '${j.id}' (spin) requires range [-6.2832, 6.2832] (got [${j.min}, ${j.max}]).`,
          );
        }
      } else if (!(j.min < 0 && j.max > 0)) {
        contractErrors.push(
          `Joint '${j.id}' (${role}) requires centered range min < 0 < max (got [${j.min}, ${j.max}]).`,
        );
      }
    };

    if (rigKind === "mechanism") {
      for (const { joint } of jointRecords.values()) {
        auditMechanismJoint(joint);
      }
    } else if (rigKind === "humanoid") {
      const hipsRec = jointRecords.get("hips_height");
      const Hh = hipsRec ? hipsRec.worldPos[1] : 0.6;
      for (const [slotId, rule] of Object.entries(HUMANOID_TABLE)) {
        const rec = jointRecords.get(slotId);
        if (!rec) {
          if (rule.required) {
            contractErrors.push(`Missing required humanoid joint '${slotId}'.`);
          }
          continue;
        }
        if (rec.joint.type !== rule.type) {
          contractErrors.push(`Humanoid joint '${slotId}' must be '${rule.type}'.`);
        }
        const axisOk = rec.joint.axis.every((v, idx) => Math.abs(v - rule.axis[idx]!) <= 1e-5);
        if (!axisOk) {
          contractErrors.push(
            `Humanoid joint '${slotId}' axis must be [${rule.axis.join(", ")}], got [${rec.joint.axis.join(", ")}].`,
          );
        }
        if (slotId === "hips_height") {
          const expMin = Math.round(-0.55 * Hh * 1000) / 1000;
          const expMaxLo = Math.round(0.06 * Hh * 1000) / 1000;
          const expMaxHi = Math.round(0.28 * Hh * 1000) / 1000;
          if (
            Math.abs(rec.joint.min - expMin) > 0.003 ||
            rec.joint.max < expMaxLo - 0.003 ||
            rec.joint.max > expMaxHi + 0.003
          ) {
            contractErrors.push(
              `hips_height range [${rec.joint.min}, ${rec.joint.max}] should match [-0.55*Hh, 0.06..0.28*Hh] = [${expMin}, ${expMaxLo}..${expMaxHi}].`,
            );
          }
        } else if (
          rule.min !== undefined &&
          rule.max !== undefined &&
          (Math.abs(rec.joint.min - rule.min) > 1e-5 || Math.abs(rec.joint.max - rule.max) > 1e-5)
        ) {
          contractErrors.push(
            `Humanoid joint '${slotId}' range must be [${rule.min}, ${rule.max}], got [${rec.joint.min}, ${rec.joint.max}].`,
          );
        }
        if (rule.parents.length === 0) {
          if (rec.nearestParentJoint !== null) {
            contractErrors.push(
              `'${slotId}' must have no ancestor joint (got '${rec.nearestParentJoint}').`,
            );
          }
        } else if (
          !rec.nearestParentJoint ||
          !rule.parents.includes(rec.nearestParentJoint)
        ) {
          contractErrors.push(
            `'${slotId}' nearest ancestor joint must be ${rule.parents.join(" or ")} (got '${rec.nearestParentJoint ?? "none"}').`,
          );
        }
        if (/_l_/.test(slotId) && !(rec.worldPos[0] > 0)) {
          contractErrors.push(
            `Left humanoid pivot '${slotId}' must sit on +X (character's own left), got x=${rec.worldPos[0].toFixed(4)}.`,
          );
        }
        if (/_r_/.test(slotId) && !(rec.worldPos[0] < 0)) {
          contractErrors.push(
            `Right humanoid pivot '${slotId}' must sit on -X (character's own right), got x=${rec.worldPos[0].toFixed(4)}.`,
          );
        }
      }

      for (const reqSocket of ["socket_hand_l", "socket_hand_r", "socket_head_top"]) {
        if (!nodeNames.has(reqSocket)) {
          contractErrors.push(`Humanoid rig is missing required empty socket node '${reqSocket}'.`);
        }
      }

      // Extra non-humanoid joints on a humanoid (e.g. visor_hinge) must follow mechanism rules
      for (const [jId, { joint }] of jointRecords) {
        if (!HUMANOID_TABLE[jId]) {
          auditMechanismJoint(joint);
        }
      }
    }
  }

  // If `spec.rig` explicitly claims `mehan-rig/v1`, surface contract violations; keep `ok` true for compilation unless structural errors exist, or surface contractWarnings clearly
  const allWarnings =
    spec.rig?.contract === "mehan-rig/v1"
      ? [...contractErrors.map((e) => `[mehan-rig/v1] ${e}`), ...warnings]
      : [...warnings, ...contractErrors];

  const restDimensions: [number, number, number] = [
    Number((Number.isFinite(maxX - minX) ? Math.max(0.01, maxX - minX) : 0).toFixed(4)),
    Number((Number.isFinite(maxY - minY) ? Math.max(0.01, maxY - minY) : 0).toFixed(4)),
    Number((Number.isFinite(maxZ - minZ) ? Math.max(0.01, maxZ - minZ) : 0).toFixed(4)),
  ];

  return {
    ok: errors.length === 0,
    contractCompliant: Boolean(spec.rig?.contract === "mehan-rig/v1" && contractErrors.length === 0 && errors.length === 0),
    rigKind,
    nodeCount,
    jointCount: jointRecords.size,
    triangleCount,
    triangleBudget,
    restMinY,
    restDimensions,
    errors,
    warnings: allWarnings,
  };
}
