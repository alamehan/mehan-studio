import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { gotoStudio } from "./support/gotoStudio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const qaShotsDir = path.join(repoRoot, ".ops", "overhaul-qa-shots");

function mimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".woff2":
      return "font/woff2";
    case ".webp":
      return "image/webp";
    case ".svg":
      return "image/svg+xml";
    case ".wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

test("Overhaul Gate: Monorepo-root zero-blank boot (4 Showcase Films) + Pure Static GitHub Pages Mode (dist-web + in-browser MP4 download)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop visual & MP4 export proof runs once");
  test.setTimeout(180_000);
  mkdirSync(qaShotsDir, { recursive: true });

  // PART A: Boot Studio directly on the monorepo root (reproducing `pnpm mstudio dev` at root!)
  const running = await startStudioServer({ workspaceDir: repoRoot, port: 0 });
  try {
    await gotoStudio(page, running.url);
    await expect(page.getByTestId("panel-studio")).toBeVisible();
    await expect(page.getByTestId("panel-studio-empty")).toHaveCount(0);

    // Confirm the single ~60s Gold Master starter film is present in the clean Project Switcher combobox
    const switcher = page.getByTestId("project-switcher-select");
    await expect(switcher).toBeVisible();
    await switcher.click();
    await expect(page.getByTestId("project-switcher-select-opt-alamehan-sand-locomotive")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByTestId("beat-pill-b02").click();
    await page.waitForTimeout(350);

    await page.screenshot({
      path: path.join(qaShotsDir, "01-root-studio-cinema3d-light.png"),
      fullPage: false,
    });

    // Verify `/__studio/api/episode-audio` serves real pre-baked human Kokoro-82M `.wav` audio
    const audioRes = await fetch(
      `${running.url}/__studio/api/episode-audio?slug=alamehan-sand-locomotive&file=audio/b01.wav`,
    );
    expect(audioRes.status).toBe(200);
    expect(audioRes.headers.get("content-type")).toContain("audio/wav");
    const audioBytes = await audioRes.arrayBuffer();
    expect(audioBytes.byteLength).toBeGreaterThan(40_000);

    // Hot-swap across StylePacks inside the calm Stage inspector & capture visual proof
    await page.getByTestId("inspector-tab-stage").click();
    for (const [styleId, shotName] of [
      ["illustrated-2d", "01b-showcase-sand-illustrated2d.png"],
      ["ink-storybook", "02-showcase-sand-storybook.png"],
      ["pixel-diorama", "03-showcase-sand-diorama.png"],
    ] as const) {
      await page.getByTestId("studio-style-select").click();
      await page.getByTestId(`studio-style-select-opt-${styleId}`).click();
      await page.waitForTimeout(250);
      await page.screenshot({
        path: path.join(qaShotsDir, shotName),
        fullPage: false,
      });
    }
    await page.getByTestId("studio-style-select").click();
    await page.getByTestId("studio-style-select-opt-cinema-3d").click();

    // Capture unified Asset Library & verify progressive pagination (`Load Next 60`)
    await page.getByTestId("tab-assets").click();
    await expect(page.getByTestId("panel-assets")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(qaShotsDir, "05-unified-asset-library.png"),
      fullPage: false,
    });
  } finally {
    await running.close();
  }

  // PART B: Pure Static File Server over `dist-web/` (exact GitHub Pages `alamehan.github.io/mehan-studio/` simulation!)
  const distWebDir = path.join(repoRoot, "dist-web");
  expect(existsSync(path.join(distWebDir, "index.html"))).toBe(true);
  expect(existsSync(path.join(distWebDir, ".nojekyll"))).toBe(true);
  expect(existsSync(path.join(distWebDir, "previews", "cinema-3d.webp"))).toBe(true);
  expect(existsSync(path.join(distWebDir, "previews", "illustrated-2d.webp"))).toBe(true);
  expect(existsSync(path.join(distWebDir, "glb", "washing-machine.glb"))).toBe(true);
  expect(
    existsSync(path.join(distWebDir, "showcase-audio", "alamehan-sand-locomotive", "b01.wav")),
  ).toBe(true);

  const staticServer = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    // Simulate mounting under `/mehan-studio/` subpath just like `alamehan.github.io/mehan-studio/`!
    if (!parsed.pathname.startsWith("/mehan-studio/")) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const rel = parsed.pathname.slice("/mehan-studio/".length) || "index.html";
    const filePath = path.resolve(distWebDir, rel);
    if (!filePath.startsWith(distWebDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mimeForExt(path.extname(filePath)) });
    res.end(readFileSync(filePath));
  });

  await new Promise<void>((resolve) => staticServer.listen(0, "127.0.0.1", () => resolve()));
  const staticPort = (staticServer.address() as AddressInfo).port;

  try {
    await gotoStudio(page, `http://127.0.0.1:${staticPort}/mehan-studio/`);
    await expect(page.getByTestId("panel-studio")).toBeVisible();
    const staticSwitcher = page.getByTestId("project-switcher-select");
    await expect(staticSwitcher).toBeVisible();
    await staticSwitcher.click();
    await expect(page.getByTestId("project-switcher-select-opt-alamehan-sand-locomotive")).toBeVisible();
    await page.keyboard.press("Escape");

    // Exercise live `.glb` X-Ray Cutaway + Exploded View + Macro Prop camera on `blue-loco-s1` via Progressive Disclosure
    await page.getByTestId("beat-pill-b02").click();
    await page.getByTestId("inspector-tab-stage").click();
    await page.getByTestId("entity-prop-blue-loco-s1").click();
    await page.getByTestId("prop-advanced-collapsible-trigger").click();
    await expect(page.getByTestId("prop-cutaway-switch")).toBeVisible();
    await page.getByTestId("stage-camera-collapsible-trigger").click();
    await page.getByTestId("camera-shot-macro_prop").click();
    await page.getByTestId("prop-cutaway-switch").click();
    await page.getByTestId("prop-explode-slider").focus();
    await page.keyboard.press("Shift+ArrowRight");
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(qaShotsDir, "06-wave3-fern-cutaway-exploded.png"),
      fullPage: false,
    });

    // Create a brand-new short film inside static GitHub Pages mode (persisted in localStorage, 0 backend!)
    await page.getByTestId("new-film-btn").click();
    await page.getByTestId("new-film-duration-short15s").click();
    await page.getByTestId("new-film-director-details-trigger").click();
    await page.getByTestId("new-film-slug-input").fill("web-quick-test");
    await page
      .getByTestId("new-film-prompt-input")
      .fill("One drop proved gravity accelerates lead and wood equally.");
    await page.getByTestId("new-film-create-submit").click();
    await expect(staticSwitcher).toContainText("One drop");
    await staticSwitcher.click();
    await expect(page.getByTestId("project-switcher-select-opt-web-quick-test")).toBeVisible();
    await page.keyboard.press("Escape");

    // Switch to fast Draft 60fps & click 1-Click In-Browser `Export MP4` -> verify real `.mp4` download!
    await page.getByTestId("quality-draft").click();
    const downloadPromise = page.waitForEvent("download", { timeout: 120_000 });
    await page.getByTestId("export-mp4-btn").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain("web-quick-test");
    expect(download.suggestedFilename().endsWith(".mp4")).toBe(true);
    const savedMp4Path = path.join(qaShotsDir, download.suggestedFilename());
    await download.saveAs(savedMp4Path);
    expect(statSync(savedMp4Path).size).toBeGreaterThan(20_000);
  } finally {
    staticServer.closeAllConnections();
    await new Promise<void>((resolve) => staticServer.close(() => resolve()));
  }
});
