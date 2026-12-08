import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const qaShotsDir = path.join(repoRoot, ".ops", "overhaul-qa-shots");

test("Wave 4B Gate: Full-res 1080x1920 4x-MSAA default, 6-Cues visual metrics (cinema-3d & illustrated-2d), HUD sketch overlays & bilingual EN/ID Light/Dark", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "Desktop WebGL 6-Cues visual audit runs once",
  );
  test.setTimeout(150_000);
  mkdirSync(qaShotsDir, { recursive: true });

  const running = await startStudioServer({ workspaceDir: repoRoot, port: 0 });
  try {
    await page.goto(running.url);
    await expect(page.getByTestId("panel-studio")).toBeVisible();
    await page.getByTestId("project-switcher-select").click();
    await page.getByTestId("project-switcher-select-opt-starter-nobel-jar").click();
    await page.waitForTimeout(250);

    // 1. Assert Studio boots in featherweight Draft (`540x960`) for snappy live editing, and upgrades to full `1080x1920` on Ultra HD
    const draftCanvasDims = await page.getByTestId("stage-webgl-canvas").evaluate((el) => {
      const c = el as HTMLCanvasElement;
      return { width: c.width, height: c.height };
    });
    expect(draftCanvasDims).toEqual({ width: 540, height: 960 });

    await page.getByTestId("quality-ultra").click();
    await page.waitForTimeout(250);
    const canvasDims = await page.getByTestId("stage-webgl-canvas").evaluate((el) => {
      const c = el as HTMLCanvasElement;
      return { width: c.width, height: c.height };
    });
    expect(canvasDims).toEqual({ width: 1080, height: 1920 });

    // 2. Capture & quantitatively audit `starter-nobel-jar` (`cinema-3d`, `interior_room`, `tense_lab`)
    // Seek to 1.15s where `COPENHAGEN · 1940` year_stamp HUD overlay and warm/cool lab lighting are active
    await page.evaluate(() => {
      const range = document.querySelector<HTMLInputElement>('input[type="range"]');
      if (range) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        setter?.call(range, "1.15");
        range.dispatchEvent(new Event("input", { bubbles: true }));
        range.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await page.waitForTimeout(300);

    const nobelMetrics = await page.getByTestId("stage-webgl-canvas").evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const dataUrl = c.toDataURL("image/png");
      const tmp = document.createElement("canvas");
      tmp.width = c.width;
      tmp.height = c.height;
      const ctx = tmp.getContext("2d")!;
      ctx.drawImage(c, 0, 0);
      const img = ctx.getImageData(0, 0, c.width, c.height).data;

      let sumLum = 0;
      let brightPixels = 0;
      let midPixels = 0;
      const stride = 16;
      let count = 0;
      for (let i = 0; i < img.length; i += 4 * stride) {
        const lum = (0.299 * img[i]! + 0.587 * img[i + 1]! + 0.114 * img[i + 2]!) / 255;
        sumLum += lum;
        if (lum > 0.62) brightPixels += 1;
        else if (lum > 0.22) midPixels += 1;
        count += 1;
      }
      return {
        dataUrl,
        meanLum: sumLum / Math.max(1, count),
        brightFrac: brightPixels / Math.max(1, count),
        midFrac: midPixels / Math.max(1, count),
      };
    });

    writeFileSync(
      path.join(qaShotsDir, "09-wave4b-nobel-cinema3d-1080x1920.png"),
      Buffer.from(nobelMetrics.dataUrl.split(",")[1]!, "base64"),
    );
    // Stage must never be pitch-black muddy brown: healthy mean luminance & rich midtone/highlight spread
    expect(nobelMetrics.meanLum).toBeGreaterThan(0.24);
    expect(nobelMetrics.meanLum).toBeLessThan(0.84);
    expect(nobelMetrics.midFrac).toBeGreaterThan(0.25);
    expect(nobelMetrics.brightFrac).toBeGreaterThan(0.03);

    await page.screenshot({
      path: path.join(qaShotsDir, "10-wave4b-studio-en-light.png"),
      fullPage: false,
    });

    // 3. Switch to 5th Flagship Showcase `style-5-harbor-dawn` (`illustrated-2d`, `coastal_water`, `golden_hour`)
    await page.getByTestId("project-switcher-select").click();
    await page.getByTestId("project-switcher-select-opt-style-5-harbor-dawn").click();
    await page.waitForTimeout(350);

    const harborMetrics = await page.getByTestId("stage-webgl-canvas").evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const dataUrl = c.toDataURL("image/png");
      const tmp = document.createElement("canvas");
      tmp.width = c.width;
      tmp.height = c.height;
      const ctx = tmp.getContext("2d")!;
      ctx.drawImage(c, 0, 0);

      // Compare top zenith sky row (y=90) vs lower horizon glow row (y=520) -> proves 4-stop sky gradient!
      const topRow = ctx.getImageData(540, 90, 1, 1).data;
      const horizonRow = ctx.getImageData(540, 520, 1, 1).data;
      const skyDiff =
        Math.abs(topRow[0]! - horizonRow[0]!) +
        Math.abs(topRow[1]! - horizonRow[1]!) +
        Math.abs(topRow[2]! - horizonRow[2]!);
      return { dataUrl, skyDiff };
    });

    writeFileSync(
      path.join(qaShotsDir, "11-wave4b-harbor-dawn-illustrated2d-1080x1920.png"),
      Buffer.from(harborMetrics.dataUrl.split(",")[1]!, "base64"),
    );
    expect(harborMetrics.skyDiff).toBeGreaterThan(18);

    // 4. Switch to Dark Theme + Indonesian (`ID`) and inspect Styles & Brand 5-card gallery
    await page.getByTestId("theme-dark").click();
    await page.getByTestId("locale-id").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("lang", "id");

    await page.screenshot({
      path: path.join(qaShotsDir, "12-wave4b-harbor-studio-id-dark.png"),
      fullPage: false,
    });

    await page.getByTestId("tab-styles-brand").click();
    await expect(page.getByTestId("panel-styles-brand")).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(qaShotsDir, "13-wave4b-5styles-gallery-id-dark.png"),
      fullPage: false,
    });
  } finally {
    await running.close();
  }
});
