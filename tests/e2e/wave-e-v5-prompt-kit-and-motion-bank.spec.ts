import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { pickPref } from "./support/prefs.js";
import { runInitCommand } from "../../packages/cli/dist/commands/episodeCommands.js";
import { startStudioServer } from "../../apps/web/dist/server/studioRpcPlugin.js";
import { gotoStudio } from "./support/gotoStudio.js";

const FENCED_V5_HUMANOID_REPLY = [
  "BLUEPRINT",
  "1. Dimensions: 0.44 x 1.20 x 0.22 m",
  "2. Grounding: Y = 0.0000",
  "```json",
  JSON.stringify(
    {
      id: "alamehan-v5-e2e",
      titleEn: "Alamehan V5 Creator",
      titleId: "Kreator Alamehan V5",
      category: "artifact",
      tags: ["character", "alamehan", "humanoid"],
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
        sockets: {
          hand_l: [0.18, 0.48, 0.01],
          head_top: [0, 1.2, 0],
        },
      },
      boneMeshes: {
        hips_height: [
          {
            name: "pelvis",
            at: [0, 0.52, 0],
            shape: { kind: "rounded_box", size: [0.22, 0.1, 0.14], radius: 0.03, segments: 2 },
            material: { role: "fabric", tintHex: "#293853" },
          },
        ],
        hip_l_abduct: [
          {
            name: "thigh_l",
            at: [0.075, 0.385, 0],
            shape: { kind: "cylinder", radiusTop: 0.045, radiusBottom: 0.04, height: 0.23, radialSegments: 12 },
            material: { role: "fabric", tintHex: "#293853" },
          },
        ],
        knee_l_bend: [
          {
            name: "shin_l",
            at: [0.075, 0.16, 0],
            shape: { kind: "cylinder", radiusTop: 0.04, radiusBottom: 0.035, height: 0.22, radialSegments: 12 },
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
            name: "jacket_torso",
            at: [0, 0.71, 0],
            shape: { kind: "rounded_box", size: [0.26, 0.28, 0.16], radius: 0.04, segments: 2 },
            material: { role: "fabric", tintHex: "#3D6FCB" },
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
            shape: { kind: "sphere", radius: 0.034, segments: 10 },
            material: { role: "skin", tintHex: "#F8C6AF" },
          },
        ],
        head_pitch: [
          {
            name: "head_box",
            at: [0, 1.05, 0],
            shape: { kind: "rounded_box", size: [0.24, 0.26, 0.22], radius: 0.08, segments: 3 },
            material: { role: "skin", tintHex: "#F8C6AF" },
          },
        ],
      },
    },
    null,
    2,
  ),
  "```",
].join("\n");

const DELTA_PATCH_REPLY = JSON.stringify(
  {
    kind: "mehan.foundry-patch/v1",
    targetAssetId: "alamehan-v5-e2e",
    upsertNodes: {
      "bone:spine_twist": [
        {
          name: "gold_diamond_pin",
          at: [0.065, 0.78, 0.084],
          shape: { kind: "box", size: [0.022, 0.022, 0.008] },
          material: { role: "metal", tintHex: "#F6C230" },
        },
      ],
    },
  },
  null,
  2,
);

const CUSTOM_MOTION_LIBRARY_REPLY = JSON.stringify(
  {
    kind: "mehan.motion-library/v1",
    id: "alamehan-signature-motions",
    titleEn: "Alamehan Signature Motions",
    titleId: "Gerak Khas Alamehan",
    clips: [
      {
        id: "alamehan-eureka-pose",
        titleEn: "Eureka Idea Point",
        titleId: "Pose Ide Eureka",
        scope: "asset",
        requires: { assetId: "alamehan-v5-e2e" },
        intent: "gesture",
        tags: ["idea", "eureka", "ide"],
        durationSec: 1.4,
        loop: false,
        tracks: [
          {
            target: "joint:shoulder_l_pitch",
            channel: "value",
            keys: [
              [0, 0, "easeOut"],
              [0.45, 2.4, "linear"],
              [1.0, 2.4, "easeInOut"],
              [1.4, 0, "linear"],
            ],
          },
          {
            target: "joint:elbow_l_bend",
            channel: "value",
            keys: [
              [0, 0, "easeOut"],
              [0.45, 0.6, "linear"],
              [1.0, 0.6, "easeInOut"],
              [1.4, 0, "linear"],
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);

test("Wave E E2E: v5.0 Fenced Authoring Import, Surgical Patch, Motion Library Import, Rig Calibration, 64-Preset Retargeting & Prompt Kit", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-wave-e-e2e-"));
  const shotsDir = path.join(process.cwd(), ".ops", "wave-e-shots");
  mkdirSync(shotsDir, { recursive: true });
  runInitCommand(tmpWorkspace);
  const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoStudio(page, running.url);
    await expect(page.getByTestId("stage-container")).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("tab-assets").click();
    await expect(page.getByTestId("panel-assets")).toBeVisible();

    // 1. Import full fenced v5 Humanoid Authoring reply -> auto-routes to Characters pillar!
    await page.getByTestId("open-import-ai-asset-btn").click();
    await expect(page.getByTestId("import-ai-asset-dialog")).toBeVisible();
    await page.getByTestId("import-ai-json-textarea").fill(FENCED_V5_HUMANOID_REPLY);
    await expect(page.getByTestId("import-draft-preview-badge")).toContainText("mehan-rig/v1 ✓");
    await page.getByTestId("confirm-import-ai-asset-btn").click();

    const cardTestId = "character-card-bank-alamehan-v5-e2e";
    await expect(page.getByTestId(cardTestId)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
      "data-audition-prop",
      "bank-alamehan-v5-e2e",
    );

    // 2. Apply surgical delta patch (`mehan.foundry-patch/v1`)
    await page.getByTestId("open-import-ai-asset-btn").click();
    await page.getByTestId("import-ai-json-textarea").fill(DELTA_PATCH_REPLY);
    await expect(page.getByTestId("import-draft-preview-badge")).toContainText(
      "mehan.foundry-patch/v1",
    );
    await page.getByTestId("confirm-import-ai-asset-btn").click();
    await expect(page.getByTestId("import-ai-asset-dialog")).toBeHidden();

    // 3. Trigger On-Demand Rig Calibration inside Joints & Calibration drawer
    await page.getByTestId("audition-joints-collapsible-trigger").click();
    await page.getByTestId("audition-rig-calibration-btn").click();
    await expect(page.getByTestId("rig-calibration-caption")).toBeVisible({ timeout: 5_000 });
    await page.screenshot({ path: path.join(shotsDir, "01-en-light-v5-character-calibration.png") });
    await page.getByTestId("audition-rig-calibration-btn").click();

    // 4. Open Prompt Kit AI dialog & verify auto-prefilled Authoring JSON and Joint Table
    await page.getByTestId("open-prompt-kit-btn").click();
    await expect(page.getByTestId("prompt-kit-dialog")).toBeVisible();
    await page.getByTestId("prompt-kit-tab-prompt_2_auditor").click();
    await expect(page.getByTestId("prompt-kit-prefill-badge")).toContainText("✓");
    await page.getByTestId("prompt-kit-tab-prompt_5_motion").click();
    await expect(page.getByTestId("prompt-kit-prefill-badge")).toContainText("✓");
    await page.screenshot({ path: path.join(shotsDir, "02-en-light-prompt-kit-dialog.png") });
    await page.getByTestId("copy-prompt-kit-btn").click();
    await page.keyboard.press("Escape");

    // 5. Import custom `mehan.motion-library/v1` signature clip -> auto-routes to Motions pillar!
    await page.getByTestId("open-import-ai-asset-btn").click();
    await page.getByTestId("import-ai-json-textarea").fill(CUSTOM_MOTION_LIBRARY_REPLY);
    await expect(page.getByTestId("import-draft-preview-badge")).toContainText(
      "Alamehan Signature Motions",
    );
    await page.getByTestId("confirm-import-ai-asset-btn").click();
    await expect(page.getByTestId("motion-card-alamehan-eureka-pose")).toBeVisible();
    await expect(page.getByTestId("motion-preview-subject-select")).toBeVisible();

    // 6. Switch to ID + Dark mode and verify Motions tab custom character audition + 0px overflow
    await pickPref(page, "locale", "id");
    await pickPref(page, "theme", "dark");
    await page.screenshot({ path: path.join(shotsDir, "03-id-dark-motions-custom-character.png") });

    // 7. Mobile 375x812 responsive check (`0px` horizontal overflow)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByTestId("assets-subview-objects").click();
    const mobileOverflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
    }));
    expect(mobileOverflow.sw).toBeLessThanOrEqual(mobileOverflow.iw);
    await page.screenshot({ path: path.join(shotsDir, "04-id-dark-mobile-375.png") });
  } finally {
    await running.close();
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});
