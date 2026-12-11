import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import type { EpisodeWordMap } from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { gotoStudio } from "./support/gotoStudio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shotsDir = path.join(repoRoot, ".ops", "p3-render-qa");

/**
 * P3 exit gate (browser side): an export can be paused mid-render and finished later. The second
 * export resumes from the stored parts instead of starting over, and the result is a complete
 * MP4 the length of the film with a key frame every 2 seconds.
 */
test("P3: browser export pauses, resumes from stored parts and yields a complete MP4", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Runs once on desktop");
  test.setTimeout(300_000);
  mkdirSync(shotsDir, { recursive: true });
  const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-p3-resume-"));
  const slug = "alamehan-sand-locomotive";
  try {
    runInitCommand(tmpWs);
    const wordMap = JSON.parse(
      readFileSync(path.join(tmpWs, "episodes", slug, "word-map.json"), "utf8"),
    ) as EpisodeWordMap;
    const running = await startStudioServer({ workspaceDir: tmpWs, port: 0 });
    try {
      await page.setViewportSize({ width: 1366, height: 900 });
      await gotoStudio(page, running.url);
      await expect(page.getByTestId("panel-studio")).toBeVisible();
      await page.getByTestId("project-switcher-select").click();
      await page.getByTestId(`project-switcher-select-opt-${slug}`).click();
      await page.getByTestId("quality-draft").click();

      const exportBtn = page.getByTestId("export-mp4-btn");
      const toast = page.getByTestId("studio-toast");

      // 1. Start, let a few 2-second parts finish, then pause.
      await exportBtn.click();
      await expect
        .poll(async () => Number(/(\d+)%/.exec((await exportBtn.textContent()) ?? "")?.[1] ?? 0), {
          timeout: 180_000,
          intervals: [250],
        })
        .toBeGreaterThanOrEqual(35);
      await exportBtn.click();
      await expect(toast).toContainText(/paused|dijeda/i, { timeout: 30_000 });

      // 2. Export again: it must resume, not restart.
      const downloadPromise = page.waitForEvent("download", { timeout: 240_000 });
      await exportBtn.click();
      const download = await downloadPromise;
      await expect(toast).toContainText(/resumed|dilanjutkan/i, { timeout: 30_000 });
      const mp4Path = path.join(shotsDir, download.suggestedFilename());
      await download.saveAs(mp4Path);

      // 3. The file is complete: full length, video + audio, key frame every 2 s.
      const req = createRequire(path.join(repoRoot, "packages", "engine", "package.json"));
      type Mediabunny = typeof import("mediabunny");
      const mod = (await import(pathToFileURL(req.resolve("mediabunny")).href)) as Mediabunny & { default?: Mediabunny };
      const MB = mod.BufferSource ? mod : mod.default!;
      const input = new MB.Input({ source: new MB.BufferSource(readFileSync(mp4Path)), formats: MB.ALL_FORMATS });
      const duration = await input.computeDuration();
      expect(Math.abs(duration - wordMap.totalDurationSec)).toBeLessThan(0.15);
      const video = await input.getPrimaryVideoTrack();
      const audio = await input.getPrimaryAudioTrack();
      expect(video).not.toBeNull();
      expect(audio).not.toBeNull();
      let frames = 0;
      let keys = 0;
      for await (const packet of new MB.EncodedPacketSink(video!).packets()) {
        frames += 1;
        if (packet.type === "key") keys += 1;
      }
      expect(frames).toBe(Math.round(wordMap.totalDurationSec * 30));
      expect(keys).toBeGreaterThanOrEqual(Math.floor(wordMap.totalDurationSec / 2));
    } finally {
      await running.close();
    }
  } finally {
    rmSync(tmpWs, { recursive: true, force: true });
  }
});
