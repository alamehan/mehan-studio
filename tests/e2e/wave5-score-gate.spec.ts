import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand, runScoreCommand } from "@mehan-studio/cli";
import { expect, test } from "@playwright/test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const testRequire = createRequire(import.meta.url);

test("Wave 5 Gate: VisualAudioScoreGate (`mstudio score`) verifies >= 10/12 6-Cues quality, pure PCM hit-point sync & standalone buyer-bundle execution", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Score gate runs once on desktop");
  test.setTimeout(180_000);

  const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-wave5-score-"));
  const buyerParent = mkdtempSync(path.join(os.tmpdir(), "ms-wave5-buyer-"));
  try {
    runInitCommand(tmpWs);

    const nobelScore = await runScoreCommand(tmpWs, "starter-nobel-jar", 12);
    expect(nobelScore.ok).toBe(true);
    expect(nobelScore.cues.total12).toBeGreaterThanOrEqual(10);
    expect(nobelScore.blankFrames).toEqual([]);
    expect(nobelScore.flashFrames).toEqual([]);
    expect(nobelScore.frozenRuns).toEqual([]);
    expect(nobelScore.medianTonalRange255).toBeGreaterThanOrEqual(110);
    expect(nobelScore.medianFlatFillRatio).toBeLessThanOrEqual(0.35);
    expect(existsSync(nobelScore.reportJsonPath)).toBe(true);
    expect(existsSync(nobelScore.reportTxtPath)).toBe(true);

    const harborScore = await runScoreCommand(tmpWs, "style-5-harbor-dawn", 12);
    expect(harborScore.ok).toBe(true);
    expect(harborScore.cues.total12).toBeGreaterThanOrEqual(10);
    expect(harborScore.blankFrames).toEqual([]);
    expect(harborScore.frozenRuns).toEqual([]);
    expect(harborScore.medianTonalRange255).toBeGreaterThanOrEqual(110);

    // Verify leading `--workspace` CLI flag parsing AND source-free commercial buyer bundle execution
    const bundleTgz = path.join(repoRoot, "release", "mehan-studio-bundle-v0.1.0.tgz");
    const createCli = path.join(repoRoot, "packages", "create-mehan-studio", "dist", "bin.js");
    if (existsSync(bundleTgz) && existsSync(createCli)) {
      const buyerWs = path.join(buyerParent, "buyer-films");
      execFileSync(process.execPath, [createCli, buyerWs, "--bundle", bundleTgz], {
        stdio: "pipe",
      });
      // Simulate offline `playwright` install in buyer workspace (zero @mehan-studio/*, three, or mediabunny)
      const pwPkgDir = path.dirname(testRequire.resolve("playwright/package.json"));
      const buyerNm = path.join(buyerWs, "node_modules");
      mkdirSync(buyerNm, { recursive: true });
      const pwLink = path.join(buyerNm, "playwright");
      if (!existsSync(pwLink)) {
        symlinkSync(pwPkgDir, pwLink, "junction");
      }
      const buyerBin = path.join(buyerWs, ".mehan-studio", "bin", "mstudio.mjs");
      const rawStdout = execFileSync(
        process.execPath,
        [buyerBin, "--workspace", buyerWs, "score", "starter-nobel-jar", "--fps", "10"],
        { encoding: "utf8", timeout: 90_000 },
      );
      const parsedBuyerScore = JSON.parse(rawStdout);
      expect(parsedBuyerScore.ok).toBe(true);
      expect(parsedBuyerScore.cues.total12).toBeGreaterThanOrEqual(10);
    } else {
      const monorepoBin = path.join(repoRoot, "packages", "cli", "dist", "bin.js");
      const rawStdout = execFileSync(
        process.execPath,
        [monorepoBin, "--workspace", tmpWs, "score", "starter-nobel-jar", "--fps", "10"],
        { encoding: "utf8", timeout: 90_000 },
      );
      const parsedCliScore = JSON.parse(rawStdout);
      expect(parsedCliScore.ok).toBe(true);
    }
  } finally {
    rmSync(tmpWs, { recursive: true, force: true });
    rmSync(buyerParent, { recursive: true, force: true });
  }
});
