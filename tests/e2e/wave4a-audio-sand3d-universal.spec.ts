import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";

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
      await page.goto(running.url);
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
        coastalScene.props.some(
          (p) =>
            p.source.type === "catalog" &&
            (p.source.assetId === "wooden-workbench" || p.source.assetId === "aqua-regia-jar"),
        ),
      ).toBe(false);
      expect(
        coastalScene.props.some(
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

      // 2. Verify Auto + Manual Sound Design (`sound_kit`) interactive controls via Progressive Disclosure
      await page.getByTestId("sound-mic-collapsible-trigger").click();
      await expect(page.getByTestId("sound-director-card")).toBeVisible();

      await page.getByTestId("beat-audio-toggle-b01").click();
      await expect(page.getByTestId("beat-audio-panel-b01")).toBeVisible();
      await page.getByTestId("add-sfx-b01-splash").click();
      await expect(page.getByTestId("remove-sfx-b01-0")).toBeVisible();

      // Remove manual cue cleanly and verify counter state change before next action
      await page.getByTestId("remove-sfx-b01-0").click();
      await expect(page.getByTestId("remove-sfx-b01-0")).toHaveCount(0);

      // 3. Open 100K Sand3D Library Drawer, wait for live search results & thumbnails, and import onto stage
      await page.getByTestId("open-sand3d-library-btn").click();
      await expect(page.getByTestId("sand3d-library-drawer")).toBeVisible();

      const searchResp = await fetch(`${running.url}/__studio/api/sand3d/search?q=lamp`);
      expect(searchResp.status).toBe(200);
      const searchJson = (await searchResp.json()) as {
        ok: boolean;
        hits: Array<{ entryId: string; dataset: string; title: string }>;
      };
      expect(searchJson.ok).toBe(true);

      if (searchJson.hits.length > 0) {
        const firstImportBtn = page
          .getByTestId("sand3d-results-list")
          .locator("button")
          .first();
        await expect(firstImportBtn).toBeVisible({ timeout: 25_000 });
        await page.screenshot({
          path: path.join(qaShotsDir, "07-wave4a-sand3d-drawer-light-en.png"),
        });

        await firstImportBtn.click();
        await expect(page.getByTestId("sand3d-library-drawer")).toHaveCount(0, {
          timeout: 35_000,
        });

        const sandCacheDir = path.join(tmpWorkspace, "custom-library", "sand3d");
        expect(existsSync(path.join(sandCacheDir, "attribution.json"))).toBe(true);
      } else {
        await page.screenshot({
          path: path.join(qaShotsDir, "07-wave4a-sand3d-drawer-light-en.png"),
        });
        await page
          .getByTestId("sand3d-library-drawer")
          .locator("button")
          .first()
          .click();
      }

      // 4. Verify Indonesian (`ID`) + Dark mode layout with 0px horizontal overflow
      await page.getByTestId("locale-id").click();
      await page.getByTestId("theme-dark").click();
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
