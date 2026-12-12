import type { ArticulatedJointSpec, BuiltCatalogProp } from "@mehan-studio/engine";
import {
  classifyExternalAiJsonPayload,
  compileAuthoringToStrictSpec,
  DeclarativeFoundrySpecSchema,
  extractJsonFromAiReply,
  type FoundryValidationReport,
  parseMotionLibraryPayload,
  validateStrictFoundrySpec,
} from "@mehan-studio/pipeline/browser";
import type { FoundryRigContract } from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { buildCatalogPropObject, DisposablePool } from "@mehan-studio/engine";
import * as THREE from "three";

export interface RigCalibrationStep {
  jointId: string;
  testValue: number;
  expectedEn: string;
  expectedId: string;
}

const BASE_CALIBRATION_STEPS: ReadonlyArray<{
  id: string;
  val: (min: number) => number;
  en: string;
  idText: string;
}> = [
  {
    id: "hips_height",
    val: (min) => Number((0.6 * min).toFixed(3)),
    en: "whole body lowers (crouch)",
    idText: "seluruh badan turun (jongkok)",
  },
  { id: "spine_pitch", val: () => 0.5, en: "torso bows forward (+Z)", idText: "badan membungkuk ke depan (+Z)" },
  { id: "spine_twist", val: () => 0.5, en: "torso turns toward own left (+X)", idText: "badan menoleh ke kiri karakter (+X)" },
  { id: "neck_yaw", val: () => 0.6, en: "head looks toward own left (+X)", idText: "kepala menoleh ke kiri karakter (+X)" },
  { id: "head_pitch", val: () => 0.4, en: "head nods down", idText: "kepala mengangguk ke bawah" },
  { id: "jaw_open", val: () => 0.3, en: "mouth opens", idText: "mulut terbuka" },
  { id: "shoulder_l_pitch", val: () => 1.4, en: "left arm raises forward (viewer right)", idText: "lengan kiri naik ke depan (kanan layar)" },
  { id: "shoulder_l_abduct", val: () => 1.2, en: "left arm raises sideways (+X)", idText: "lengan kiri merentang ke samping (+X)" },
  { id: "elbow_l_bend", val: () => 1.4, en: "left forearm flexes forward", idText: "siku kiri menekuk ke depan" },
  { id: "wrist_l_bend", val: () => 0.6, en: "left hand tips forward", idText: "pergelangan kiri menekuk ke depan" },
  { id: "shoulder_r_pitch", val: () => 1.4, en: "right arm raises forward (viewer left)", idText: "lengan kanan naik ke depan (kiri layar)" },
  { id: "shoulder_r_abduct", val: () => 1.2, en: "right arm raises sideways (-X)", idText: "lengan kanan merentang ke samping (-X)" },
  { id: "elbow_r_bend", val: () => 1.4, en: "right forearm flexes forward", idText: "siku kanan menekuk ke depan" },
  { id: "wrist_r_bend", val: () => 0.6, en: "right hand tips forward", idText: "pergelangan kanan menekuk ke depan" },
  { id: "hip_l_pitch", val: () => 1.0, en: "left leg swings forward", idText: "kaki kiri mengayun ke depan" },
  { id: "hip_l_abduct", val: () => 0.5, en: "left leg spreads sideways (+X)", idText: "kaki kiri membuka ke samping (+X)" },
  { id: "knee_l_bend", val: () => 1.2, en: "left shin folds backward", idText: "lutut kiri menekuk ke belakang" },
  { id: "ankle_l_pitch", val: () => 0.4, en: "left toes lift up", idText: "ujung kaki kiri terangkat" },
  { id: "hip_r_pitch", val: () => 1.0, en: "right leg swings forward", idText: "kaki kanan mengayun ke depan" },
  { id: "hip_r_abduct", val: () => 0.5, en: "right leg spreads sideways (-X)", idText: "kaki kanan membuka ke samping (-X)" },
  { id: "knee_r_bend", val: () => 1.2, en: "right shin folds backward", idText: "lutut kanan menekuk ke belakang" },
  { id: "ankle_r_pitch", val: () => 0.4, en: "right toes lift up", idText: "ujung kaki kanan terangkat" },
];

export const RIG_CALIBRATION_STEP_DUR_SEC = 1.4; // 0.6s ease in -> 0.4s hold -> 0.4s return

export function buildRigCalibrationSteps(
  jointSpecs: readonly ArticulatedJointSpec[],
): RigCalibrationStep[] {
  const byId = new Map(jointSpecs.map((j) => [j.id, j]));
  const out: RigCalibrationStep[] = [];
  for (const step of BASE_CALIBRATION_STEPS) {
    const j = byId.get(step.id);
    if (!j) continue;
    const rawVal = step.val(j.min);
    const clamped = Math.max(j.min, Math.min(j.max, rawVal));
    out.push({
      jointId: step.id,
      testValue: clamped,
      expectedEn: step.en,
      expectedId: step.idText,
    });
  }
  return out;
}

export function evaluateRigCalibrationAt(
  steps: readonly RigCalibrationStep[],
  elapsedSec: number,
): {
  jointId: string;
  currentValue: number;
  testValue: number;
  captionEn: string;
  captionId: string;
  stepIndex: number;
  totalSteps: number;
} | null {
  if (steps.length === 0) return null;
  const totalDur = steps.length * RIG_CALIBRATION_STEP_DUR_SEC;
  const wrapped = ((elapsedSec % totalDur) + totalDur) % totalDur;
  const idx = Math.min(steps.length - 1, Math.floor(wrapped / RIG_CALIBRATION_STEP_DUR_SEC));
  const local = wrapped - idx * RIG_CALIBRATION_STEP_DUR_SEC;
  const step = steps[idx]!;

  const easeInOut = (u: number) =>
    u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;

  let factor = 0;
  if (local < 0.6) {
    factor = easeInOut(local / 0.6);
  } else if (local < 1.0) {
    factor = 1;
  } else {
    factor = 1 - easeInOut((local - 1.0) / 0.4);
  }
  const currentValue = step.testValue * factor;
  const valStr = step.testValue >= 0 ? `+${step.testValue.toFixed(2)}` : step.testValue.toFixed(2);
  return {
    jointId: step.jointId,
    currentValue,
    testValue: step.testValue,
    captionEn: `${step.jointId}  ${valStr}  →  ${step.expectedEn}`,
    captionId: `${step.jointId}  ${valStr}  →  ${step.expectedId}`,
    stepIndex: idx + 1,
    totalSteps: steps.length,
  };
}

export function formatFallbackJointTableFromTemplate(options: {
  assetId: string;
  rig?: FoundryRigContract;
  restHeightM: number;
  joints: readonly ArticulatedJointSpec[];
  parts: readonly string[];
}): string {
  const rigKind =
    options.rig?.kind ?? (options.joints.length > 0 ? "mechanism" : "static");
  const cleanId = options.assetId.replace(/^bank-/, "");
  const lines: string[] = [
    `ASSET: ${cleanId} (rig kind ${rigKind}, rest height H = ${Number(options.restHeightM.toFixed(3))})`,
  ];
  for (const j of options.joints) {
    lines.push(
      `- ${j.id}: ${j.type}, axis [${j.axis.map((v) => Number(v.toFixed(4))).join(", ")}], min ${Number(j.min.toFixed(4))}, max ${Number(j.max.toFixed(4))}`,
    );
  }
  if (options.joints.length === 0) {
    lines.push("- (no articulated joints — use universal root tracks or part: targets)");
  }
  if (options.parts.length > 0) {
    lines.push(`PART TARGETS: ${options.parts.slice(0, 48).join(", ")}`);
  }
  return lines.join("\n");
}

export interface DraftPreviewInspection {
  ok: boolean;
  kind: "glb" | "usda" | "foundry_asset" | "foundry_patch" | "motion_library" | "invalid";
  summary: string;
  validation?: FoundryValidationReport;
}

export function inspectImportDraftPayload(options: {
  pendingGlb: { fileName: string; byteLength: number } | null;
  jsonDraft: string;
  isId: boolean;
}): DraftPreviewInspection | null {
  const { pendingGlb, jsonDraft, isId } = options;
  if (pendingGlb) {
    const kb = (pendingGlb.byteLength / 1024).toFixed(1);
    return {
      ok: true,
      kind: "glb",
      summary: isId
        ? `Siap impor file binary GLB: ${pendingGlb.fileName} (${kb} KB)`
        : `Ready to import GLB binary: ${pendingGlb.fileName} (${kb} KB)`,
    };
  }
  const trimmed = jsonDraft.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("#usda")) {
    return {
      ok: true,
      kind: "usda",
      summary: isId
        ? "Siap mengompilasi teks OpenUSD (#usda 1.0)"
        : "Ready to compile OpenUSD (#usda 1.0)",
    };
  }

  try {
    const parsed = extractJsonFromAiReply(trimmed);
    const payloadClass = classifyExternalAiJsonPayload(parsed);

    if (payloadClass === "motion_library") {
      const libs = parseMotionLibraryPayload(parsed);
      const totalClips = libs.reduce((acc, l) => acc + l.clips.length, 0);
      const firstLib = libs[0]!;
      return {
        ok: true,
        kind: "motion_library",
        summary: isId
          ? `Siap mengimpor ${totalClips} preset gerak (${firstLib.titleId})`
          : `Ready to import ${totalClips} motion clip(s) (${firstLib.titleEn})`,
      };
    }

    if (payloadClass === "foundry_patch") {
      const firstPatch = (Array.isArray(parsed) ? parsed[0] : parsed) as {
        targetAssetId?: string;
      };
      const target = firstPatch?.targetAssetId ?? "asset";
      return {
        ok: true,
        kind: "foundry_patch",
        summary: isId
          ? `Siap menerapkan Patch Bedah (mehan.foundry-patch/v1) ke '${target}'`
          : `Ready to apply Surgical Delta Patch (mehan.foundry-patch/v1) to '${target}'`,
      };
    }

    const unwrapped =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? Array.isArray((parsed as { specs?: unknown[] }).specs)
          ? (parsed as { specs: unknown[] }).specs
          : (parsed as { spec?: unknown }).spec !== undefined
            ? [(parsed as { spec: unknown }).spec]
            : [parsed]
        : Array.isArray(parsed)
          ? parsed
          : [parsed];

    if (unwrapped.length === 1) {
      const strictRaw = compileAuthoringToStrictSpec(unwrapped[0]);
      const strictSpec = DeclarativeFoundrySpecSchema.parse(strictRaw);
      const val = validateStrictFoundrySpec(strictSpec);
      const title = isId ? strictSpec.titleId : strictSpec.titleEn;
      return {
        ok: val.ok,
        kind: "foundry_asset",
        validation: val,
        summary: isId
          ? `Siap kompilasi '${title}' · ${val.triangleCount.toLocaleString("id-ID")} tris · ${val.jointCount} sendi${val.contractCompliant ? " · mehan-rig/v1 ✓" : ""}`
          : `Ready to compile '${title}' · ${val.triangleCount.toLocaleString()} tris · ${val.jointCount} joints${val.contractCompliant ? " · mehan-rig/v1 ✓" : ""}`,
      };
    }

    const names: string[] = [];
    for (const item of unwrapped) {
      const strictRaw = compileAuthoringToStrictSpec(item);
      const strictSpec = DeclarativeFoundrySpecSchema.parse(strictRaw);
      names.push(isId ? strictSpec.titleId : strictSpec.titleEn);
    }
    return {
      ok: true,
      kind: "foundry_asset",
      summary: isId
        ? `Siap mengompilasi ${unwrapped.length} aset JSON (${names.slice(0, 2).join(", ")}${names.length > 2 ? "..." : ""})`
        : `Ready to compile ${unwrapped.length} JSON assets (${names.slice(0, 2).join(", ")}${names.length > 2 ? "..." : ""})`,
    };
  } catch (err) {
    return {
      ok: false,
      kind: "invalid",
      summary: err instanceof Error ? err.message : "Invalid JSON",
    };
  }
}

/**
 * Renders a crisp 1600×1600 2×2 turnaround contact sheet (`FRONT (+Z)`, `3/4 FRONT`, `RIGHT (+X)`, `BACK (-Z)`)
 * of any catalog/local_bank prop in its current joint pose and triggers a PNG download (`<id>-4view.png`)
 * for instant multimodal feedback with Prompt 2 & Prompt 3.
 */
export function renderAndDownload4ViewTurnaroundPng(options: {
  assetId: string;
  styleId: string;
  theme: "light" | "dark";
  dimensions: readonly [number, number, number];
  frontYawRad?: number;
  jointValues?: Readonly<Record<string, number>>;
}): boolean {
  const cellSize = 800;
  const sheetSize = cellSize * 2;
  const glCanvas = document.createElement("canvas");
  glCanvas.width = cellSize;
  glCanvas.height = cellSize;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
  } catch {
    return false;
  }

  const pool = new DisposablePool();
  const pedestalGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.05, 48);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: options.theme === "dark" ? 0x222938 : 0xe7e2d8,
    roughness: 0.86,
    metalness: 0.04,
  });

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(cellSize, cellSize, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene3d = new THREE.Scene();
    const isDark = options.theme === "dark";
    scene3d.background = new THREE.Color(isDark ? 0x131720 : 0xf4f1ea);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.95);
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(2.8, 4.4, 3.4);
    keyLight.castShadow = true;
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    rimLight.position.set(-2.6, 2.5, -2.8);
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.025;
    pedestal.receiveShadow = true;
    scene3d.add(hemi, keyLight, rimLight, pedestal);

    const stylePack = defaultStyleRegistry.get(options.styleId);
    const builtProp: BuiltCatalogProp = buildCatalogPropObject({
      propId: "turnaround-prop",
      assetId: options.assetId,
      seed: 42,
      stylePack,
      pool,
    });
    builtProp.root.rotation.y = options.frontYawRad ?? 0;
    if (builtProp.resetJoints) builtProp.resetJoints();
    if (builtProp.setJointValue && options.jointValues) {
      for (const [jId, val] of Object.entries(options.jointValues)) {
        builtProp.setJointValue(jId, val);
      }
    }
    scene3d.add(builtProp.root);

    const [w, h, d] = options.dimensions;
    const maxSpan = Math.max(0.2, w, h, d);
    const targetY = Math.max(0.12, h * 0.48);
    const camDist = Math.min(8.5, Math.max(1.05, maxSpan * 1.95));
    const camera = new THREE.PerspectiveCamera(32, 1, 0.08, 50);

    const views: ReadonlyArray<{
      label: string;
      yaw: number;
      pitch: number;
      gx: number;
      gy: number;
    }> = [
      { label: "FRONT (+Z)", yaw: 0, pitch: 0.08, gx: 0, gy: 0 },
      { label: "3/4 TOP-FRONT", yaw: 0.62, pitch: 0.28, gx: cellSize, gy: 0 },
      { label: "RIGHT (+X)", yaw: Math.PI * 0.5, pitch: 0.08, gx: 0, gy: cellSize },
      { label: "BACK (-Z)", yaw: Math.PI, pitch: 0.08, gx: cellSize, gy: cellSize },
    ];

    const outCanvas = document.createElement("canvas");
    outCanvas.width = sheetSize;
    outCanvas.height = sheetSize;
    const ctx = outCanvas.getContext("2d");
    if (!ctx) return false;

    for (const v of views) {
      const cosP = Math.cos(v.pitch);
      camera.position.set(
        Math.sin(v.yaw) * cosP * camDist,
        targetY + Math.sin(v.pitch) * camDist,
        Math.cos(v.yaw) * cosP * camDist,
      );
      camera.lookAt(0, targetY, 0);
      renderer.render(scene3d, camera);
      ctx.drawImage(glCanvas, v.gx, v.gy, cellSize, cellSize);

      // Crisp corner badge
      ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.82)" : "rgba(255, 255, 255, 0.88)";
      ctx.fillRect(v.gx + 18, v.gy + 18, 210, 36);
      ctx.fillStyle = isDark ? "#f8fafc" : "#0f172a";
      ctx.font = "700 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(v.label, v.gx + 30, v.gy + 42);
    }

    // Subtle divider crosshair
    ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.22)" : "rgba(15, 23, 42, 0.12)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cellSize, 0);
    ctx.lineTo(cellSize, sheetSize);
    ctx.moveTo(0, cellSize);
    ctx.lineTo(sheetSize, cellSize);
    ctx.stroke();

    const cleanSlug = options.assetId.replace(/^bank-/, "");
    const link = document.createElement("a");
    link.download = `${cleanSlug}-4view.png`;
    link.href = outCanvas.toDataURL("image/png");
    link.click();
    return true;
  } finally {
    pool.disposeAll();
    pedestalGeo.dispose();
    pedestalMat.dispose();
    renderer.dispose();
    try {
      renderer.forceContextLoss?.();
    } catch {
      // Safe cleanup
    }
  }
}
