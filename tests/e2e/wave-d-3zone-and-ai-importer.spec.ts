import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { runInitCommand } from "../../packages/cli/dist/commands/episodeCommands.js";
import { startStudioServer } from "../../packages/studio/dist/server/studioRpcPlugin.js";
import { gotoStudio } from "./support/gotoStudio.js";

const SAMPLE_AI_ASSET_JSON = JSON.stringify(
  {
    id: "ai-espresso-lever-rig",
    titleEn: "Articulated Espresso Lever Machine",
    titleId: "Mesin Espresso Tuas Bersendi",
    category: "artifact",
    tags: ["espresso", "coffee", "articulated", "barista"],
    rootNodes: [
      {
        name: "chassis_body",
        translation: [0, 0.16, 0],
        shape: { kind: "rounded_box", size: [0.28, 0.32, 0.26], radius: 0.018, segments: 2 },
        material: { role: "metal", tintHex: 14261030 },
      },
      {
        name: "brew_lever_pivot",
        translation: [0, 0.25, 0.13],
        joint: {
          id: "brew_lever_hinge",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.65,
          max: 0.75,
          initial: 0,
        },
        children: [
          {
            name: "lever_arm",
            translation: [0, 0.09, 0.04],
            rotationDeg: [22, 0, 0],
            shape: { kind: "cylinder", radiusTop: 0.012, radiusBottom: 0.012, height: 0.18 },
            material: { role: "wood", tintHex: 6043422 },
          },
        ],
      },
    ],
  },
  null,
  2,
);

test("Wave D E2E: 3-Zone 100dvh Asset Library, + Import AI Asset Modal, Auto-Sweep Joints & Surface Motion Presets", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-wave-d-e2e-"));
  runInitCommand(tmpWorkspace);
  const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

  try {
    await gotoStudio(page, running.url);
    await expect(page.getByTestId("stage-container")).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("tab-assets").click();
    await expect(page.getByTestId("panel-assets")).toBeVisible();
    // Context-aware Topbar hides film project controls while in Asset Library
    await expect(page.getByTestId("project-switcher-select")).toHaveCount(0);
    await expect(page.getByTestId("new-film-btn")).toHaveCount(0);
    await expect(page.getByTestId("export-mp4-btn")).toHaveCount(0);

    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.iw);

    // 1. Open `+ Import AI Asset` modal and paste external AI JSON
    await page.getByTestId("open-import-ai-asset-btn").click();
    await expect(page.getByTestId("import-ai-asset-dialog")).toBeVisible();
    await page.getByTestId("import-ai-json-textarea").fill(SAMPLE_AI_ASSET_JSON);
    await page.getByTestId("confirm-import-ai-asset-btn").click();

    // 2. Verify imported AI asset appears at the top of 3D Objects & mounts on the 60fps 3D stage
    const cardId = "prop-bank-card-bank-ai-espresso-lever-rig";
    await expect(page.getByTestId(cardId)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
      "data-audition-prop",
      "bank-ai-espresso-lever-rig",
    );

    // 3. Test Zoom In/Fit/Fullscreen Theater & Calm Surface Motion + On-Demand Joints drawer
    await page.getByTestId("audition-zoom-in-btn").click();
    await expect(page.getByTestId("audition-webgl-canvas")).not.toHaveAttribute(
      "data-audition-zoom",
      "1.00",
    );
    await page.getByTestId("audition-zoom-fit-btn").click();
    await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
      "data-audition-zoom",
      "1.00",
    );
    await page.getByTestId("audition-fullscreen-btn").click();
    await expect(page.getByTestId("audition-viewport-box")).toHaveAttribute(
      "data-fullscreen",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("audition-viewport-box")).toHaveAttribute(
      "data-fullscreen",
      "false",
    );

    await page.getByTestId("audition-object-motion-drop_bounce").click();
    await expect(page.getByTestId("audition-object-motion-drop_bounce")).toHaveClass(/is-active/);

    await page.getByTestId("audition-joints-collapsible-trigger").click();
    await expect(page.getByTestId("audition-autosweep-joints-btn")).toBeVisible();
    await page.getByTestId("audition-autosweep-joints-btn").click();

    // 4. Add the imported AI asset directly into the active scene
    await page.getByTestId("audition-add-prop-btn").click();
    await expect(page.getByTestId("stage-container")).toBeVisible();
  } finally {
    await running.close();
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});
