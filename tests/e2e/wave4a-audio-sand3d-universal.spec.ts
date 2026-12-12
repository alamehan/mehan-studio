import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { pickPref } from "./support/prefs.js";
import { gotoStudio } from "./support/gotoStudio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const qaShotsDir = path.join(repoRoot, ".ops", "overhaul-qa-shots");

test("Wave 4A Gate: De-biased universal prompt staging, automatic Kokoro-82M human voice + auto/manual sound_kit SFX, and 100K Sand3D USDA->GLB import", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Runs once on desktop-chromium");
  test.setTimeout(120_000);

  mkdirSync(qaShotsDir, { recursive: true });
  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-wave4a-e2e-"));

  try {
    runInitCommand(tmpWorkspace);
    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoStudio(page, running.url);
      await expect(page.getByTestId("stage-container")).toBeVisible();

      // Up-to-date server must NOT show stale server-build mismatch warning
      await expect(page.getByTestId("server-build-mismatch-banner")).toHaveCount(0);

      // 1. Create a brand-new Coastal Lighthouse & Sailboat film via `+ New Film`
      await page.getByTestId("new-film-btn").click();
      await expect(page.getByTestId("new-film-dialog")).toBeVisible();

      // Pick the first universal Quick Story Blueprint ("Coastal Lighthouse")
      await page.getByTestId("new-film-dialog").locator(".ms-chip").first().click();
      await page.getByTestId("new-film-dialog").locator('button[type="submit"], .ms-btn-primary').last().click();

      await expect(page.getByTestId("new-film-dialog")).toHaveCount(0, { timeout: 45_000 });

      const coastalEpDir = path.join(tmpWorkspace, "episodes", "dawn-lighthouse-sail");
      expect(existsSync(path.join(coastalEpDir, "scene.json"))).toBe(true);
      const coastalScene = JSON.parse(
        readFileSync(path.join(coastalEpDir, "scene.json"), "utf8"),
      ) as SceneDocumentV1;

      // Zero bias check: coastal prompt builds `coastal_water` with lighthouse & sailboat (0 Nobel workbench / jar!)
      expect(coastalScene.environment.builder).toBe("coastal_water");
      expect(
        [...coastalScene.props, ...coastalScene.scenes.flatMap((a) => a.props)].some(
          (p) =>
            p.source.type === "catalog" &&
            (p.source.assetId === "wooden-workbench" || p.source.assetId === "aqua-regia-jar"),
        ),
      ).toBe(false);
      expect(
        [...coastalScene.props, ...coastalScene.scenes.flatMap((a) => a.props)].some(
          (p) => p.source.type === "catalog" && p.source.assetId === "coastal-lighthouse",
        ),
      ).toBe(true);

      // Automatic human neural voice check: every beat has recordedAudioPath + real WAV bytes served HTTP 200
      for (const beat of coastalScene.beats) {
        expect(beat.recordedAudioPath).toBe(`audio/${beat.id}.wav`);
        const diskWav = path.join(coastalEpDir, beat.recordedAudioPath!);
        expect(existsSync(diskWav)).toBe(true);
        expect(readFileSync(diskWav).byteLength).toBeGreaterThan(15_000);

        const audioResp = await fetch(
          `${running.url}/__studio/api/episode-audio?slug=dawn-lighthouse-sail&file=${encodeURIComponent(
            beat.recordedAudioPath!,
          )}`,
        );
        expect(audioResp.status).toBe(200);
        expect(audioResp.headers.get("content-type")).toContain("audio/wav");
      }

      // 2. Verify Sound & Subtitles tab controls
      await page.getByTestId("inspector-tab-sound").click();
      await expect(page.getByTestId("studio-music-stem-select")).toBeVisible();
      await expect(page.getByTestId("ambient-tone-select")).toBeVisible();
      await expect(page.getByTestId("auto-sfx-switch")).toBeVisible();

      // 3. Open unified Asset Library from Stage inspector, search for lamp, and stage onto active scene
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("open-sand3d-library-btn").click();
      await expect(page.getByTestId("panel-assets")).toBeVisible();
      await page.getByTestId("assets-subview-objects").click();

      await page.getByTestId("local-prop-search-input").fill("lamp");
      await expect(page.getByTestId("prop-bank-card-sand3d-lamp")).toBeVisible();
      await page.getByTestId("prop-bank-card-sand3d-lamp").click();
      await page.screenshot({
        path: path.join(qaShotsDir, "07-wave4a-unified-assets-light-en.png"),
      });

      await page.getByTestId("audition-add-prop-btn").click();
      await expect(page.getByTestId("panel-studio")).toBeVisible();

      // 4. Verify Indonesian (`ID`) + Dark mode layout with 0px horizontal overflow
      await pickPref(page, "locale", "id");
      await pickPref(page, "theme", "dark");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

      const horizOverflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(horizOverflowPx).toBeLessThanOrEqual(0);

      await page.screenshot({
        path: path.join(qaShotsDir, "08-wave4a-coastal-stage-dark-id.png"),
      });
    } finally {
      await running.close();
    }
  } finally {
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});
