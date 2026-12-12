/**
 * Golden path on the static web app (`dist-web/`, as GitHub Pages serves it):
 * open → Director's Desk → paste an AI plan → build → shot stills → switch tabs (nothing lost)
 * → MP4 export → probe the file. Locally the export is Final (1080p); on CI, which has no GPU,
 * it is Draft (540p) so a software renderer finishes it. Each step's time is written to
 * `test-results/golden-path-<project>.json` as the baseline for MASTER-PLAN §10.
 *
 * Run `pnpm build:web` first.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { BufferSource, Input, MP4 } from "mediabunny";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<
  string,
  Record<string, unknown> & { title: string; aspect: string }
>;

let site: Awaited<ReturnType<typeof serveDistWeb>>;
test.beforeAll(async () => {
  site = await serveDistWeb();
});
test.afterAll(async () => {
  await site?.close();
});

// CI runners render WebGL in software: a Final 1080p export would take far longer than the job.
const DRAFT_EXPORT = Boolean(process.env.CI);

test("golden path: idea to a probed MP4 on the static site", async ({ page }, info) => {
  test.setTimeout(DRAFT_EXPORT ? 1_800_000 : 900_000);
  const metrics: Record<string, number | string> = { project: info.project.name, export: DRAFT_EXPORT ? "draft" : "final" };
  const mark = (key: string, since: number) => {
    metrics[key] = Math.round(performance.now() - since);
  };

  // 1. The app opens on Home with the one-time studio setup; New film opens the Desk with the
  //    recommended setup already filled in. The film switcher and "+ New film" belong to the Studio.
  let t0 = performance.now();
  await page.goto(site.url);
  await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
  mark("deskVisibleMs", t0);
  await expect(page.getByTestId("home-setup-card")).toBeVisible();
  await expect(page.getByTestId("project-switcher-select")).toHaveCount(0);
  await expect(page.getByTestId("new-film-btn")).toHaveCount(0);
  await page.getByTestId("home-new-film").click();
  await expect(page.getByTestId("directors-desk")).toBeVisible();
  await expect(page.getByTestId("desk-setup-summary")).toContainText("9:16");

  // 2. Paste a plan from any chat AI and build (Autopilot renders every still).
  const aspect = info.project.name.startsWith("mobile") ? "9:16" : "16:9";
  const intent = { ...INTENTS["kitchen-day"]!, aspect, duration: "test8s" };
  await page.getByTestId("itf-idea").fill(intent.title);
  await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent, null, 2)}\n\`\`\``);
  t0 = performance.now();
  await page.getByTestId("itf-build").click();
  await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });
  mark("buildMs", t0);
  const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li");
  await expect(stills.first()).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 180_000 });
  mark("buildToStillsMs", t0);
  const stillCount = await stills.count();
  expect(stillCount).toBeGreaterThanOrEqual(2);

  // 3. A trip to the Studio keeps the Desk as it was; playback runs smoothly enough to measure.
  await page.getByTestId("tab-studio").click();
  await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.getByTestId("play-pause-btn").click();
  metrics.studioPlaybackFps = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let frames = 0;
        const start = performance.now();
        const tick = () => {
          frames += 1;
          if (performance.now() - start < 3000) requestAnimationFrame(tick);
          else resolve(Math.round((frames * 1000) / (performance.now() - start)));
        };
        requestAnimationFrame(tick);
      }),
  );
  await page.getByTestId("play-pause-btn").click();
  if (DRAFT_EXPORT) await page.getByTestId("quality-draft").click();
  await page.getByTestId("tab-pipeline").click();
  await expect(page.getByTestId("pipeline-shot-stills-grid").locator("li")).toHaveCount(stillCount);

  // 4. Production renders only an approved plan; approval is the scene's hash.
  await page.getByTestId("desk-rail-production").click();
  await expect(page.getByTestId("desk-production-needs-approval")).toBeVisible();
  await expect(page.getByTestId("desk-export-mp4")).toHaveCount(0);
  await page.getByTestId("desk-rail-preproduction").click();
  await page.getByTestId("desk-approve-lock").click();
  await expect(page.getByTestId("desk-rail-preproduction")).toHaveClass(/is-done/);
  await expect(page.getByTestId("desk-step-production")).toBeVisible();

  // 5. Export at the default 30 fps: only a finished download marks the step done.
  await expect(page.getByTestId("desk-export-fps-30")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("desk-rail-production")).not.toHaveClass(/is-done/);
  t0 = performance.now();
  const download = page.waitForEvent("download", { timeout: DRAFT_EXPORT ? 1_700_000 : 840_000 });
  await page.getByTestId("desk-export-mp4").click();
  await expect(page.getByTestId("desk-export-cancel")).toBeVisible();
  const file = await download;
  mark("exportMs", t0);
  await expect(page.getByTestId("desk-rail-production")).toHaveClass(/is-done/, { timeout: 30_000 });
  await expect(page.getByTestId("desk-result-ready")).toBeVisible();
  await expect(page.getByTestId("desk-result-score")).toContainText("/100");
  const srt = page.waitForEvent("download");
  await page.getByTestId("desk-result-srt").click();
  expect(readFileSync(await (await srt).path(), "utf8")).toMatch(/^1\n00:00:0\d,\d{3} --> /);

  // 6. Probe: one video and one audio track, the canvas size, audio and video within 40 ms.
  expect(file.suggestedFilename()).toMatch(/\.mp4$/);
  const bytes = readFileSync(await file.path());
  metrics.mp4Bytes = bytes.byteLength;
  const input = new Input({ source: new BufferSource(bytes), formats: [MP4] });
  try {
    const [video] = await input.getVideoTracks();
    const [audio] = await input.getAudioTracks();
    expect(video, "video track").toBeTruthy();
    expect(audio, "audio track").toBeTruthy();
    const [w, h] = (aspect === "9:16" ? [1080, 1920] : [1920, 1080]).map((n) => (DRAFT_EXPORT ? n / 2 : n));
    expect([video!.displayWidth, video!.displayHeight]).toEqual([w, h]);
    const videoSec = await video!.computeDuration();
    const audioSec = await audio!.computeDuration();
    metrics.videoSec = Number(videoSec.toFixed(3));
    metrics.avDeltaMs = Math.round(Math.abs(videoSec - audioSec) * 1000);
    expect(videoSec).toBeGreaterThan(4);
    expect(metrics.avDeltaMs).toBeLessThanOrEqual(40);
  } finally {
    input.dispose();
  }

  const outDir = path.join(repoRoot, "test-results");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `golden-path-${info.project.name}.json`), `${JSON.stringify(metrics, null, 2)}\n`);
  await info.attach("metrics", { body: JSON.stringify(metrics, null, 2), contentType: "application/json" });
});
