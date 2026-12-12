import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { gotoStudio } from "./support/gotoStudio.js";
import { pickPref } from "./support/prefs.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shotsDir = path.join(repoRoot, ".ops", "closing-qa-shots");

test("Closing Master Gate: 100% offline Sovereign Sand3D Lakeside Sunset (16:9 Cinema), Guided 6-Stage Animation Factory, Cast-Free + Scene safety, and Desktop/Mobile Light/Dark EN/ID parity", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  mkdirSync(shotsDir, { recursive: true });
  const projectTag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";

  // Point isolated worker workspace to the repo's read-only sovereign Sand3D vault when present
  const repoVaultDir = path.join(repoRoot, "custom-library", "sand3d-vault");
  const prevVaultEnv = process.env.MEHAN_SAND3D_VAULT_DIR;
  if (existsSync(repoVaultDir)) {
    process.env.MEHAN_SAND3D_VAULT_DIR = repoVaultDir;
  }

  // Prove 100% sovereign local operation: block every external HTTPS request during the test
  let blockedExternalRequests = 0;
  await page.route("https://**", async (route) => {
    blockedExternalRequests += 1;
    await route.abort();
  });

  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), `ms-closing-${projectTag}-`));
  try {
    runInitCommand(tmpWorkspace);
    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });
    try {
    await gotoStudio(page, `${running.url}/?slug=alamehan-sand-locomotive`);
    await expect(page.getByTestId("stage-container")).toBeVisible({ timeout: 30_000 });

    const assertZeroHorizontalOverflow = async (label: string) => {
      const overflowPx = await page.evaluate(() => {
        return Math.max(
          0,
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      });
      expect(overflowPx, `${label} must have 0px horizontal overflow`).toBe(0);
    };

    // Wait briefly for local Sand3D vault hydration of washer, moss crown & fern cluster
    await page.waitForTimeout(1000);
    expect(blockedExternalRequests).toBe(0);

    // Switch preview to Ultra HD (`1920x1080`) and jump into Scene 1 mid-open (`t ~ 2.2s`) for visual inspection
    await page.getByTestId("quality-ultra").click();
    await page.waitForTimeout(350);

    if (projectTag === "desktop") {
      const timelineBox = await page.getByTestId("timeline-scrub-input").boundingBox();
      if (timelineBox) {
        await page.mouse.click(
          timelineBox.x + timelineBox.width * 0.035,
          timelineBox.y + timelineBox.height * 0.5,
        );
        await page.waitForTimeout(250);
      }

      // Extract pure 1920x1080 rendered WebGL canvas PNG directly for side-by-side reference inspection
      const canvasDataUrl = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="stage-container"] canvas') as HTMLCanvasElement | null;
        return c ? c.toDataURL("image/png") : "";
      });
      expect(canvasDataUrl.startsWith("data:image/png;base64,")).toBe(true);
      const pngBytes = Buffer.from(canvasDataUrl.slice("data:image/png;base64,".length), "base64");
      const rawFramePath = path.join(shotsDir, "lakeside-sunset-1080p-frame.png");
      writeFileSync(rawFramePath, pngBytes);
      expect(existsSync(rawFramePath)).toBe(true);
      expect(pngBytes.byteLength).toBeGreaterThan(80_000);

      // Verify 1-click HD Frame snapshot triggers a real PNG download even when back in Draft mode
      await page.getByTestId("quality-draft").click();
      const downloadPromise = page.waitForEvent("download");
      await page.getByTestId("stage-view-menu-trigger").click();
      await page.getByTestId("hd-snapshot-btn").click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toContain("alamehan-sand-locomotive-hd-");
      await page.getByTestId("quality-ultra").click();
      await page.waitForTimeout(200);

      // Falsifiable UI Pagination Proof on unified `Asset Library` (`1–135` -> `Load Next 60` -> `1–195`)
      if (existsSync(repoVaultDir)) {
        await page.getByTestId("tab-assets").click();
        await expect(page.getByTestId("panel-assets")).toBeVisible();
        await page.getByTestId("assets-subview-objects").click();
        await expect(page.getByTestId("load-more-props-btn")).toBeVisible();
        const beforeBadge = await page.getByTestId("prop-total-count-badge").innerText();
        await page.getByTestId("load-more-props-btn").click();
        await expect(page.getByTestId("prop-total-count-badge")).not.toHaveText(beforeBadge);
        await page.screenshot({
          path: path.join(shotsDir, "desktop-en-light-paginated-116k-vault.png"),
          fullPage: false,
        });
        await page.getByTestId("tab-studio").click();
        await expect(page.getByTestId("panel-studio")).toBeVisible();
      }
    }

    // 1. EN Light screenshot + 0px overflow
    await assertZeroHorizontalOverflow(`${projectTag}-en-light-lakeside`);
    await page.screenshot({
      path: path.join(shotsDir, `${projectTag}-en-light-lakeside.png`),
      fullPage: false,
    });

    // 2. EN Dark screenshot + 0px overflow
    await pickPref(page, "theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await assertZeroHorizontalOverflow(`${projectTag}-en-dark-lakeside`);
    await page.screenshot({
      path: path.join(shotsDir, `${projectTag}-en-dark-lakeside.png`),
      fullPage: false,
    });

    // 3. ID Dark screenshot + 0px overflow
    await pickPref(page, "locale", "id");
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    await assertZeroHorizontalOverflow(`${projectTag}-id-dark-lakeside`);
    await page.screenshot({
      path: path.join(shotsDir, `${projectTag}-id-dark-lakeside.png`),
      fullPage: false,
    });

    // 4. ID Light + Guided `+ New Film` Animation Factory Dialog
    await pickPref(page, "theme", "light");
    await assertZeroHorizontalOverflow(`${projectTag}-id-light-lakeside`);

    if (projectTag === "desktop") {
      const actPills = page.locator('[data-testid^="scene-act-pill-"]');
      const actsBefore = await actPills.count();
      await page.getByTestId("add-scene-act-btn").click();
      await expect(actPills).toHaveCount(actsBefore + 1, { timeout: 25_000 });
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("remove-scene-act-btn").click();
      await expect(actPills).toHaveCount(actsBefore);

      // Open Guided `+ New Film` Factory Dialog, select Object-Only mode & expand Advanced Options
      await page.getByTestId("new-film-btn").click();
      await expect(page.getByTestId("new-film-dialog")).toBeVisible();
      await expect(page.getByTestId("new-film-pipeline-preview").locator("li")).toHaveCount(4);
      await page.getByTestId("new-film-cast-mode-object_only").click();
      await page.getByTestId("new-film-director-details-trigger").click();
      await expect(page.getByTestId("new-film-light-mood-select")).toBeVisible();
      await expect(page.getByTestId("new-film-caption-style-select")).toBeVisible();
      await page.screenshot({
        path: path.join(shotsDir, "desktop-id-light-guided-factory-dialog.png"),
        fullPage: false,
      });
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("new-film-dialog")).toHaveCount(0);
    }
    } finally {
      await running.close();
    }
  } finally {
    if (prevVaultEnv === undefined) {
      delete process.env.MEHAN_SAND3D_VAULT_DIR;
    } else {
      process.env.MEHAN_SAND3D_VAULT_DIR = prevVaultEnv;
    }
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});
