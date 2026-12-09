import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearCustomCatalogProps,
  clearCustomMotionClips,
  registerCustomCatalogProps,
  registerCustomMotionLibraries,
  STARTER_MOTION_CLIPS,
} from "@mehan-studio/assets-core";
import {
  applyRetargetedCharacterPresetToGlb,
  buildCatalogPropObject,
  DisposablePool,
  evaluateMotionClipsAt,
  getOrParseCatalogGlbTemplate,
  registerExternalGlbBytes,
} from "@mehan-studio/engine";
import {
  applyFoundryPatch,
  autoSnapAuthoringToGround,
  buildMigrationTableFromStrictSpec,
  buildPrefilledPromptText,
  buildUniversalSceneFromPrompt,
  compileAuthoringToStrictSpec,
  compileDeclarativeFoundryPayloadToBankRecords,
  compileDeclarativeFoundrySpecToBankRecord,
  formatJointTableForPrompt5,
  loadWorkspaceAssetBankSync,
  loadWorkspaceMotionBankSync,
  PROMPT_KIT_CARDS,
  parseMotionLibraryPayload,
  saveEntryToWorkspaceAssetBankSync,
  saveLibraryToWorkspaceMotionBankSync,
  validateStrictFoundrySpec,
} from "@mehan-studio/pipeline";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";

const SAMPLE_HUMANOID_AUTHORING = {
  id: "v5-test-creator",
  titleEn: "V5 Test Creator",
  titleId: "Kreator Uji V5",
  category: "artifact",
  tags: ["character", "creator", "humanoid"],
  rig: { contract: "mehan-rig/v1", kind: "humanoid" },
  humanoidRig: {
    hips: [0, 0.52, 0],
    spine: [0, 0.58, 0],
    neck: [0, 0.86, 0],
    head: [0, 0.91, 0],
    shoulder: [0.18, 0.82, 0],
    elbow: [0.18, 0.67, 0],
    wrist: [0.18, 0.53, 0],
    hip: [0.075, 0.5, 0],
    knee: [0.075, 0.27, 0],
    ankle: [0.075, 0.05, 0],
    jaw: [0, 0.94, 0.06],
    sockets: {
      hand_l: [0.18, 0.48, 0.01],
      head_top: [0, 1.2, 0],
      back: [0, 0.72, -0.09],
    },
  },
  boneMeshes: {
    hips_height: [
      {
        name: "pelvis_core",
        at: [0, 0.52, 0],
        shape: { kind: "rounded_box", size: [0.22, 0.1, 0.14], radius: 0.03, segments: 2 },
        material: { role: "fabric", tintHex: "#293853" },
      },
    ],
    hip_l_abduct: [
      {
        name: "thigh_l",
        at: [0.075, 0.385, 0],
        shape: { kind: "cylinder", radiusTop: 0.045, radiusBottom: 0.04, height: 0.23, radialSegments: 14 },
        material: { role: "fabric", tintHex: "#293853" },
      },
    ],
    knee_l_bend: [
      {
        name: "shin_l",
        at: [0.075, 0.16, 0],
        shape: { kind: "cylinder", radiusTop: 0.04, radiusBottom: 0.035, height: 0.22, radialSegments: 14 },
        material: { role: "fabric", tintHex: "#293853" },
      },
    ],
    ankle_l_pitch: [
      {
        name: "foot_l",
        at: [0.075, 0.025, 0.03],
        shape: { kind: "rounded_box", size: [0.085, 0.05, 0.16], radius: 0.015, segments: 2 },
        material: { role: "fabric", tintHex: "#3D6FCB" },
      },
    ],
    spine_twist: [
      {
        name: "torso_jacket",
        at: [0, 0.71, 0],
        shape: { kind: "rounded_box", size: [0.26, 0.28, 0.16], radius: 0.04, segments: 3 },
        material: { role: "fabric", tintHex: "#3D6FCB" },
      },
      {
        name: "lapel_l",
        mirrorX: true,
        at: [0.06, 0.78, 0.085],
        rotationDeg: [0, 0, -18],
        shape: { kind: "box", size: [0.04, 0.12, 0.012] },
        material: { role: "fabric", tintHex: "#293853" },
      },
    ],
    shoulder_l_abduct: [
      {
        name: "upper_arm_l",
        at: [0.18, 0.745, 0],
        shape: { kind: "cylinder", radiusTop: 0.036, radiusBottom: 0.032, height: 0.15, radialSegments: 12 },
        material: { role: "fabric", tintHex: "#3D6FCB" },
      },
    ],
    elbow_l_bend: [
      {
        name: "forearm_l",
        at: [0.18, 0.6, 0],
        shape: { kind: "cylinder", radiusTop: 0.032, radiusBottom: 0.028, height: 0.14, radialSegments: 12 },
        material: { role: "fabric", tintHex: "#3D6FCB" },
      },
    ],
    wrist_l_bend: [
      {
        name: "hand_l",
        at: [0.18, 0.495, 0],
        shape: { kind: "sphere", radius: 0.034, segments: 12 },
        material: { role: "skin", tintHex: "#F8C6AF" },
      },
    ],
    neck_yaw: [
      {
        name: "neck_col",
        at: [0, 0.885, 0],
        shape: { kind: "cylinder", radiusTop: 0.036, radiusBottom: 0.04, height: 0.06, radialSegments: 12 },
        material: { role: "skin", tintHex: "#F8C6AF" },
      },
    ],
    head_pitch: [
      {
        name: "head_cranium",
        at: [0, 1.05, 0],
        shape: { kind: "rounded_box", size: [0.24, 0.26, 0.22], radius: 0.08, segments: 3 },
        material: { role: "skin", tintHex: "#F8C6AF" },
      },
      {
        name: "eye_l",
        mirrorX: true,
        at: [0.052, 1.05, 0.112],
        shape: { kind: "sphere", radius: 0.016, segments: 10 },
        material: { role: "stone", tintHex: "#272D39" },
      },
    ],
    jaw_open: [
      {
        name: "chin_jaw",
        at: [0, 0.93, 0.075],
        shape: { kind: "box", size: [0.05, 0.02, 0.03] },
        material: { role: "skin", tintHex: "#F8C6AF" },
      },
    ],
  },
};

const tempDirs: string[] = [];
afterEach(() => {
  clearCustomMotionClips();
  clearCustomCatalogProps("local_bank");
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("Wave E — Asset & Motion Factory v5.0 Native Studio Integration (Phases 1–4)", () => {
  it("Phase 1: extracts fenced AI replies, compiles v5 humanoidRig + mirrorX, applies delta patches, auto-snaps Y=0, and persists .authoring.json", () => {
    const fencedAiReply = [
      "BLUEPRINT",
      "1. Dimensions: 0.44 x 1.20 x 0.22 m",
      "2. Grounding: foot_l center 0.025 - half 0.025 = 0.0000",
      "```json",
      JSON.stringify(SAMPLE_HUMANOID_AUTHORING, null, 2),
      "```",
    ].join("\n");

    const records = compileDeclarativeFoundryPayloadToBankRecords(fencedAiReply);
    expect(records).toHaveLength(1);
    const rec = records[0]!;
    expect(rec.validation.ok).toBe(true);
    expect(rec.validation.contractCompliant).toBe(true);
    expect(rec.validation.rigKind).toBe("humanoid");
    expect(rec.validation.jointCount).toBe(22);
    expect(Math.abs(rec.validation.restMinY)).toBeLessThan(1e-4);
    expect(rec.entry.catalogEntry.rig?.kind).toBe("humanoid");
    expect(rec.entry.catalogEntry.sockets.socket_hand_l).toBeDefined();
    expect(rec.entry.catalogEntry.sockets.socket_hand_r).toBeDefined();
    expect(rec.entry.catalogEntry.sockets.socket_head_top).toBeDefined();

    // Surgical delta patch (`mehan.foundry-patch/v1`) with asymmetric `mirrorX: false` accessory
    const patchedAuthoring = applyFoundryPatch(rec.authoringSpec, {
      kind: "mehan.foundry-patch/v1",
      targetAssetId: "v5-test-creator",
      upsertNodes: {
        "bone:head_pitch": [
          {
            name: "creator_pin",
            at: [0, 1.185, 0.05],
            shape: { kind: "box", size: [0.04, 0.02, 0.02] },
            material: { role: "metal", tintHex: "#F6C230" },
          },
        ],
        "bone:elbow_l_bend": [
          {
            name: "watch_l",
            mirrorX: false,
            at: [0.18, 0.555, 0],
            shape: { kind: "cylinder", radiusTop: 0.036, radiusBottom: 0.036, height: 0.02, radialSegments: 12 },
            material: { role: "metal", tintHex: "#272D39" },
          },
        ],
      },
    });
    const patchedRec = compileDeclarativeFoundrySpecToBankRecord(patchedAuthoring);
    expect(patchedRec.validation.contractCompliant).toBe(true);
    expect(patchedRec.entry.catalogEntry.parts).toContain("watch_l");
    expect(patchedRec.entry.catalogEntry.parts).not.toContain("watch_r");

    // Generated mirror guard rejects direct edit on `eye_r`
    expect(() =>
      applyFoundryPatch(rec.authoringSpec, {
        kind: "mehan.foundry-patch/v1",
        targetAssetId: "v5-test-creator",
        deleteNodes: ["eye_r"],
      }),
    ).toThrow(/generated/);

    // Auto-Snap Y=0 fixes floating assets in authoring space
    const floatingProp = {
      id: "floating-cube",
      titleEn: "Floating Cube",
      titleId: "Kubus Melayang",
      category: "artifact",
      rig: { contract: "mehan-rig/v1", kind: "static" },
      rootNodes: [
        {
          name: "cube",
          translation: [0, 0.25, 0],
          shape: { kind: "box", size: [0.2, 0.2, 0.2] },
          material: { role: "stone", tintHex: "#64748B" },
        },
      ],
    };
    const valBefore = validateStrictFoundrySpec(compileAuthoringToStrictSpec(floatingProp));
    expect(valBefore.restMinY).toBeCloseTo(0.15, 4);
    const snapped = autoSnapAuthoringToGround(floatingProp, valBefore.restMinY);
    const valAfter = validateStrictFoundrySpec(compileAuthoringToStrictSpec(snapped));
    expect(valAfter.restMinY).toBeCloseTo(0, 5);

    // Joint Table & Migration Table helpers
    const jointTable = formatJointTableForPrompt5(rec.strictSpec, rec.validation.restDimensions[1]);
    expect(jointTable).toContain("ASSET: v5-test-creator (rig kind humanoid");
    expect(jointTable).toContain("shoulder_l_pitch: revolute");
    const mig = buildMigrationTableFromStrictSpec(rec.strictSpec);
    expect(mig.kind).toBe("mehan.migration-table/v1");
    expect(mig.joints.length).toBe(22);

    // Disk persistence of `.glb` + `specs/<id>.authoring.json`
    const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-v5-bank-"));
    tempDirs.push(tmpWs);
    saveEntryToWorkspaceAssetBankSync(tmpWs, rec.entry, rec.glbBytes, rec.authoringSpec);
    const reloaded = loadWorkspaceAssetBankSync(tmpWs);
    expect(reloaded.manifest.entries).toHaveLength(1);
    expect(reloaded.authoringSpecsById.get(rec.entry.catalogEntry.id)?.id).toBe("v5-test-creator");
  });

  it("Phase 2: validates 33 Starter Motion Clips, persists MotionBankFs, and evaluates entrance hold, role norm, and humanoid foot-plant", () => {
    expect(STARTER_MOTION_CLIPS.length).toBe(33);

    const espressoMotionAiReply = [
      "MOTION BLUEPRINT",
      "- `barista-pull` | asset | action | 1.6s",
      "```json",
      JSON.stringify({
        kind: "mehan.motion-library/v1",
        id: "barista-rig-motions",
        titleEn: "Barista Rig Motions",
        titleId: "Gerak Mesin Barista",
        clips: [
          {
            id: "barista-pull",
            titleEn: "Pull Lever",
            titleId: "Tarik Tuas",
            scope: "asset",
            requires: { assetId: "barista-rig" },
            intent: "action",
            tags: ["coffee", "brew", "seduh"],
            durationSec: 1.6,
            loop: false,
            tracks: [
              {
                target: "joint:brew_lever_hinge",
                channel: "norm",
                keys: [
                  [0, 0, "easeInOut"],
                  [0.6, 1, "linear"],
                  [1.1, 1, "easeInOut"],
                  [1.6, 0, "linear"],
                ],
              },
            ],
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsedLibs = parseMotionLibraryPayload(espressoMotionAiReply);
    expect(parsedLibs).toHaveLength(1);
    const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-v5-motions-"));
    tempDirs.push(tmpWs);
    saveLibraryToWorkspaceMotionBankSync(tmpWs, parsedLibs[0]!);
    const loadedBank = loadWorkspaceMotionBankSync(tmpWs);
    expect(loadedBank.libraries).toHaveLength(1);
    expect(loadedBank.libraries[0]!.clips[0]!.id).toBe("barista-pull");

    // Entrance pre-start hold (`drop-bounce-in`)
    const dropClip = STARTER_MOTION_CLIPS.find((c) => c.id === "drop-bounce-in")!;
    const preHold = evaluateMotionClipsAt({
      timeSec: 5.05,
      restHeightM: 0.8,
      joints: new Map(),
      sceneStartSec: 5.0,
      scheduledClips: [{ clip: dropClip, startSec: 5.3 }],
    });
    expect(preHold.posOffset[1]).toBeCloseTo(0.35 * 0.8, 4);
    expect(preHold.scaleMul[1]).toBeCloseTo(0.001, 4);

    // Role norm mapping (`hinge-open` followed by persistent open state)
    const hingeOpen = STARTER_MOTION_CLIPS.find((c) => c.id === "hinge-open")!;
    const mockJoints = new Map([
      [
        "oven_door_hinge",
        {
          id: "oven_door_hinge",
          type: "revolute" as const,
          axis: [1, 0, 0] as [number, number, number],
          min: 0,
          max: 1.4,
          initial: 0,
        },
      ],
    ]);
    const afterOpen = evaluateMotionClipsAt({
      timeSec: 2.5,
      restHeightM: 0.9,
      joints: mockJoints,
      scheduledClips: [{ clip: hingeOpen, startSec: 0.5 }],
    });
    expect(afterOpen.jointValues.get("oven_door_hinge")).toBeCloseTo(1.4, 4);

    // Legacy humanoid alias + inverted axis-dot sign alignment in MotionClipEvaluator
    const waveRight = STARTER_MOTION_CLIPS.find((c) => c.id === "humanoid-wave-right")!;
    const legacyHumanoidJoints = new Map([
      [
        "shoulder_r_joint",
        {
          id: "shoulder_r_joint",
          type: "revolute" as const,
          axis: [1, 0, 0] as [number, number, number], // opposite to canonical [-1, 0, 0]
          min: -2.4,
          max: 2.4,
          initial: 0,
        },
      ],
    ]);
    const legacyWaveEval = evaluateMotionClipsAt({
      timeSec: 0.5,
      restHeightM: 1.2,
      joints: legacyHumanoidJoints,
      scheduledClips: [{ clip: waveRight, startSec: 0 }],
    });
    expect(legacyWaveEval.jointValues.has("shoulder_r_joint")).toBe(true);
    expect(legacyWaveEval.jointValues.get("shoulder_r_joint")!).toBeLessThan(-1.0);
  });

  it("Phase 3: retargets 64 MehanRig presets onto mehan-rig/v1 JSON characters with exact physical side & axis calibration", () => {
    const rec = compileDeclarativeFoundrySpecToBankRecord(SAMPLE_HUMANOID_AUTHORING);
    const assetId = rec.entry.catalogEntry.id;
    registerExternalGlbBytes(assetId, rec.glbBytes);
    const tpl = getOrParseCatalogGlbTemplate(assetId)!;
    const pool = new DisposablePool();
    const built = buildCatalogPropObject({
      propId: "creator-1",
      assetId,
      seed: 42,
      stylePack: defaultStyleRegistry.get("cinema-3d"),
      pool,
    });

    const worldPos = (nodeName: string) => {
      built.root.updateMatrixWorld(true);
      const obj = built.root.getObjectByName(nodeName)!;
      return new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
    };

    built.resetJoints?.();
    const restHandL = worldPos("socket_hand_l");
    const restHandR = worldPos("socket_hand_r");
    const restHead = worldPos("socket_head_top");
    expect(restHandL.x).toBeGreaterThan(0.1);
    expect(restHandR.x).toBeLessThan(-0.1);

    // `salute_ready` raises MehanRig's `shoulderR` (+X = character's LEFT `_l`) forward & up!
    built.resetJoints?.();
    applyRetargetedCharacterPresetToGlb({
      instance: built as unknown as Parameters<typeof applyRetargetedCharacterPresetToGlb>[0]["instance"],
      joints: tpl.joints,
      rig: rec.entry.catalogEntry.rig,
      restHeightM: rec.entry.catalogEntry.dimensions[1],
      activeClip: "salute_ready",
      clipLocalSec: 0.8,
      timeSec: 0.8,
    });
    const saluteHandL = worldPos("socket_hand_l");
    expect(saluteHandL.y).toBeGreaterThan(restHandL.y + 0.25);

    // `bow_respect` pitches torso & head forward (+Z)
    built.resetJoints?.();
    applyRetargetedCharacterPresetToGlb({
      instance: built as unknown as Parameters<typeof applyRetargetedCharacterPresetToGlb>[0]["instance"],
      joints: tpl.joints,
      rig: rec.entry.catalogEntry.rig,
      restHeightM: rec.entry.catalogEntry.dimensions[1],
      activeClip: "bow_respect",
      clipLocalSec: 0.8,
      timeSec: 0.8,
    });
    const bowHead = worldPos("socket_head_top");
    expect(bowHead.z).toBeGreaterThan(restHead.z + 0.08);

    // `sit_work` lowers pelvis and swings knees/thighs forward (+Z)
    built.resetJoints?.();
    applyRetargetedCharacterPresetToGlb({
      instance: built as unknown as Parameters<typeof applyRetargetedCharacterPresetToGlb>[0]["instance"],
      joints: tpl.joints,
      rig: rec.entry.catalogEntry.rig,
      restHeightM: rec.entry.catalogEntry.dimensions[1],
      activeClip: "sit_work",
      clipLocalSec: 0.8,
      timeSec: 0.8,
      isSeated: true,
    });
    const sitFootL = worldPos("foot_l");
    expect(sitFootL.z).toBeGreaterThan(0.15);

    pool.disposeAll();
  });

  it("Phase 4: keeps PromptKitRegistry complete & token-clean and wires custom motion-bank clips in UniversalPromptDirector", () => {
    expect(PROMPT_KIT_CARDS.length).toBe(7);
    for (const card of PROMPT_KIT_CARDS) {
      expect(card.basePrompt.length).toBeGreaterThan(1500);
      expect(card.basePrompt).not.toMatch(/\{\{[A-Z_]+\}\}/);
    }

    const prefilledPrompt5 = buildPrefilledPromptText({
      cardId: "prompt_5_motion",
      selectedAssetTitle: "Retro Espresso",
      jointTableText: "ASSET: retro-espresso (rig kind mechanism, rest height H = 0.45)\n- brew_lever_hinge: revolute, axis [1, 0, 0], min 0, max 1.2",
      userRequestNote: "Pull an espresso shot",
    });
    expect(prefilledPrompt5).toContain("INPUT JOINT TABLE (AUTO-FILLED FROM MEHAN STUDIO)");
    expect(prefilledPrompt5).toContain("brew_lever_hinge");
    expect(prefilledPrompt5).toContain("Pull an espresso shot");

    // Register a custom mechanism prop + signature `asset` motion clip and verify Director picks `clip`
    const espressoProp = compileDeclarativeFoundrySpecToBankRecord({
      id: "espresso",
      titleEn: "Espresso Machine",
      titleId: "Mesin Espresso",
      category: "artifact",
      tags: ["espresso", "coffee"],
      rig: { contract: "mehan-rig/v1", kind: "mechanism" },
      rootNodes: [
        {
          name: "body",
          translation: [0, 0.15, 0],
          shape: { kind: "box", size: [0.28, 0.3, 0.25] },
          material: { role: "metal", tintHex: "#DC2626" },
        },
        {
          name: "lever_pivot",
          translation: [0, 0.25, 0.13],
          joint: { id: "lever_hinge", type: "revolute", axis: [1, 0, 0], min: 0, max: 1.2, initial: 0 },
          children: [
            {
              name: "lever_rod",
              translation: [0, 0.08, 0],
              shape: { kind: "cylinder", radiusTop: 0.01, radiusBottom: 0.01, height: 0.16, radialSegments: 10 },
              material: { role: "metal", tintHex: "#CBD5E1" },
            },
          ],
        },
      ],
    });
    registerCustomCatalogProps([espressoProp.entry.catalogEntry]);
    const customLibs = parseMotionLibraryPayload({
      kind: "mehan.motion-library/v1",
      id: "espresso-custom-lib",
      titleEn: "Espresso Motions",
      titleId: "Gerak Espresso",
      clips: [
        {
          id: "espresso-brew-shot",
          titleEn: "Brew Espresso Shot",
          titleId: "Seduh Espresso",
          scope: "asset",
          requires: { assetId: "espresso" },
          intent: "action",
          tags: ["espresso", "brew", "coffee"],
          durationSec: 1.8,
          loop: false,
          tracks: [
            {
              target: "joint:lever_hinge",
              channel: "norm",
              keys: [
                [0, 0, "easeInOut"],
                [0.7, 1, "linear"],
                [1.8, 0, "linear"],
              ],
            },
          ],
        },
      ],
    });
    registerCustomMotionLibraries(customLibs);

    const scene = buildUniversalSceneFromPrompt({
      episodeSlug: "espresso-clip-film",
      prompt: "In a cozy morning kitchen, brew a fresh espresso coffee on the desk.",
      durationTarget: "short15s",
      assetPolicy: "local_only",
      extraLocalCatalogProps: [espressoProp.entry.catalogEntry],
    });
    const allPropActions = scene.beats.flatMap((b) => b.propActions);
    expect(allPropActions.some((pa) => pa.clip === "espresso-brew-shot")).toBe(true);
  });
});
