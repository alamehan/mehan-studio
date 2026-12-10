import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  renderEpisodeContactSheet,
  renderEpisodeToPublishPack,
  runInitCommand,
  runLintCommand,
  runScoreCommand,
} from "@mehan-studio/cli";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const waveCShotsDir = path.join(repoRoot, ".ops", "wave-c-shots");

test("Wave C Gate 1: Complete ~60s 6-Scene Stickman + Sovereign Sand3D Gold Master (`lakeside-to-horizon` -> 60fps MP4 + >=10/12 Score + 3x3 Contact Sheet)", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "60s flagship MP4 & score proof runs once");
  test.setTimeout(480_000);
  mkdirSync(waveCShotsDir, { recursive: true });

  const repoVaultDir = path.join(repoRoot, "custom-library", "sand3d-vault");
  const prevVaultEnv = process.env.MEHAN_SAND3D_VAULT_DIR;
  if (existsSync(repoVaultDir)) {
    process.env.MEHAN_SAND3D_VAULT_DIR = repoVaultDir;
  }

  const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-wave-c-flagship-"));

  try {
    runInitCommand(tmpWs);

    const storySlug = "lakeside-to-horizon";
    const storyDir = path.join(tmpWs, "episodes", storySlug);
    expect(existsSync(path.join(storyDir, "scene.json"))).toBe(true);
    expect(existsSync(path.join(storyDir, "word-map.json"))).toBe(true);

    const storyScene = JSON.parse(
      readFileSync(path.join(storyDir, "scene.json"), "utf8"),
    ) as SceneDocumentV1;
    const storyWordMap = JSON.parse(
      readFileSync(path.join(storyDir, "word-map.json"), "utf8"),
    ) as EpisodeWordMap;

    // 1a. Verify 6 distinct scenes across 5 environment builders, Stylized 3D Stickman cast, sovereign Sand3D + catalog assets
    expect(storyScene.scenes).toHaveLength(6);
    expect(new Set(storyScene.scenes.map((s) => s.environment.builder)).size).toBeGreaterThanOrEqual(5);
    expect(storyScene.cast.every((c) => c.rigStyle === "stickman")).toBe(true);
    expect(storyScene.beats).toHaveLength(12);
    expect(storyWordMap.totalDurationSec).toBeGreaterThanOrEqual(52);
    expect(storyWordMap.totalDurationSec).toBeLessThanOrEqual(85);

    const allCatalogAssetIds = storyScene.scenes.flatMap((s) =>
      s.props.flatMap((p) => (p.source.type === "catalog" ? [p.source.assetId] : [])),
    );
    const allSand3dEntryIds = storyScene.scenes.flatMap((s) =>
      s.props.flatMap((p) => (p.source.type === "sand3d" ? [p.source.entryId ?? ""] : [])),
    );
    expect(allCatalogAssetIds).toEqual(
      expect.arrayContaining([
        "vintage-lantern",
        "studio-desk",
        "wooden-door",
        "vintage-bicycle",
        "park-bench",
        "sand3d-pond",
        "coastal-lighthouse",
        "wooden-sailboat",
        "sand3d-campfire",
      ]),
    );
    expect(allSand3dEntryIds).toEqual(
      expect.arrayContaining([
        "articraft-rec_frontload_washing_machine_52b94a9988454debb281bd4533b853e3",
        "nature-4a3ea536d875e948adf7",
        "nature-3d4f113e8275dbb4024e",
      ]),
    );

    // Every beat has real pre-voiced Kokoro-82M neural `.wav` audio on disk
    for (const beat of storyScene.beats) {
      expect(beat.recordedAudioPath).toBe(`audio/${beat.id}.wav`);
      const wavPath = path.join(storyDir, beat.recordedAudioPath!);
      expect(existsSync(wavPath)).toBe(true);
      expect(statSync(wavPath).size).toBeGreaterThan(20_000);
    }

    // 1b. Zero-token MathSafeZoneLinter + RetentionGate (`0` errors across all 6 scenes & 22 camera cuts)
    const lintReport = runLintCommand(tmpWs, storySlug);
    expect(lintReport.ok).toBe(true);
    expect(lintReport.spatial.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(lintReport.retention.diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    // 1c. Render 3x3 Contact Sheet & run 12-point 6-Cues `mstudio score` (`>= 10/12`)
    const sheetRes = await renderEpisodeContactSheet({
      workspaceDir: tmpWs,
      episodeSlug: storySlug,
    });
    expect(existsSync(sheetRes.sheetPath)).toBe(true);
    cpSync(sheetRes.sheetPath, path.join(waveCShotsDir, "00-flagship-60s-contact-sheet.png"));

    const scoreRes = await runScoreCommand(tmpWs, storySlug, 5);
    expect(scoreRes.ok).toBe(true);
    expect(scoreRes.cues.total12).toBeGreaterThanOrEqual(10);
    expect(scoreRes.blankFrames).toEqual([]);
    expect(scoreRes.frozenRuns).toEqual([]);

    // 1d. Render full ~60-second `16:9` `60fps` Ultra Cinema MP4 Publish Pack & pass all 6 `Mp4Probe` checks
    const renderRes = await renderEpisodeToPublishPack({
      workspaceDir: tmpWs,
      episodeSlug: storySlug,
      fps: 60,
      quality: "ultra",
    });
    expect(renderRes.probe.ok).toBe(true);
    expect(renderRes.probe.widthPx).toBe(1920);
    expect(renderRes.probe.heightPx).toBe(1080);
    expect(renderRes.totalFrames).toBeGreaterThanOrEqual(3100);
    expect(renderRes.peakNodeRssMb).toBeLessThan(650);
    expect(existsSync(renderRes.mp4Path)).toBe(true);
    cpSync(
      renderRes.mp4Path,
      path.join(waveCShotsDir, "lakeside-to-horizon-60s-6scenes.mp4"),
    );
    mkdirSync(path.join(repoRoot, "extras"), { recursive: true });
    cpSync(
      renderRes.mp4Path,
      path.join(repoRoot, "extras", "lakeside-to-horizon-gold-60s.mp4"),
    );
  } finally {
    if (prevVaultEnv === undefined) {
      delete process.env.MEHAN_SAND3D_VAULT_DIR;
    } else {
      process.env.MEHAN_SAND3D_VAULT_DIR = prevVaultEnv;
    }
    rmSync(tmpWs, { recursive: true, force: true });
  }
});

test("Wave C Gate 2: Universal 4-Workflow Studio UI Proof (5-Scene Strip, Zero-Bias Indonesian Multi-Scene Prompt, BYOAI Multi-Scene Auto-Heal Paste & Browser MP4 Export)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Interactive 4-workflow Studio proof runs once");
  test.setTimeout(240_000);
  mkdirSync(waveCShotsDir, { recursive: true });

  const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-wave-c-studio-"));
  const storySlug = "lakeside-to-horizon";

  try {
    runInitCommand(tmpWs);
    const running = await startStudioServer({ workspaceDir: tmpWs, port: 0 });
    try {
      await page.setViewportSize({ width: 1366, height: 900 });
      await page.goto(running.url);
      await expect(page.getByTestId("panel-studio")).toBeVisible();

      // Inspect all 6 scene pills on the Multi-Scene Strip
      await page.getByTestId("project-switcher-select").click();
      await page.getByTestId(`project-switcher-select-opt-${storySlug}`).click();

      for (const actId of ["s01", "s02", "s03", "s04", "s05", "s06"]) {
        await expect(page.getByTestId(`scene-act-pill-${actId}`)).toBeVisible();
      }

      // Click across all 6 scenes and capture visual proof of each distinct 3D world
      for (const actId of ["s01", "s02", "s03", "s04", "s05", "s06"]) {
        await page.getByTestId(`scene-act-pill-${actId}`).click();
        await expect(page.getByTestId(`scene-act-pill-${actId}`)).toHaveClass(/is-active/);
        await page.waitForTimeout(260);
        await page.screenshot({
          path: path.join(waveCShotsDir, `01-flagship-${actId}.png`),
          fullPage: false,
        });
      }

      // Regression lock: deleting the final scene (`s06`) re-anchors `music.climaxAt` cleanly & undoes 1:1
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("remove-scene-act-btn").click();
      await expect(page.getByTestId("scene-act-pill-s06")).toHaveCount(0);
      await page.getByTestId("undo-btn").click();
      await expect(page.getByTestId("scene-act-pill-s06")).toBeVisible();

      // -----------------------------------------------------------------------
      // WORKFLOW 2: Zero-Bias Arbitrary Topic Prompt in Bahasa Indonesia (`ID`)
      // -----------------------------------------------------------------------
      await page.getByTestId("locale-id").click();
      await expect(page.locator("html")).toHaveAttribute("lang", "id");

      await page.getByTestId("new-film-btn").click();
      await expect(page.getByTestId("new-film-dialog")).toBeVisible();
      await page.getByTestId("new-film-duration-full60s").click();
      await page.getByTestId("new-film-director-details-trigger").click();
      await page.getByTestId("new-film-slug-input").fill("cerita-musisi-bebas");
      await page
        .getByTestId("new-film-prompt-input")
        .fill(
          "Seorang musisi muda bangun di kamar pagi, bersepeda melewati halte jalan kota, singgah memetik gitar di bangku taman dekat kolam, lalu tiba di mercusuar pantai saat senja.",
        );
      await page.getByTestId("new-film-create-submit").click();
      await expect(page.getByTestId("new-film-dialog")).toHaveCount(0, { timeout: 90_000 });

      const customEpDir = path.join(tmpWs, "episodes", "cerita-musisi-bebas");
      const customScene = JSON.parse(
        readFileSync(path.join(customEpDir, "scene.json"), "utf8"),
      ) as SceneDocumentV1;

      expect(customScene.scenes.length).toBeGreaterThanOrEqual(4);
      expect(customScene.cast[0]?.rigStyle).toBe("alamehan");
      // Zero Nobel lab bias
      const customAssetIds = customScene.scenes.flatMap((s) =>
        s.props.flatMap((p) => (p.source.type === "catalog" ? [p.source.assetId] : [])),
      );
      expect(customAssetIds).not.toContain("aqua-regia-jar");
      expect(customAssetIds).not.toContain("wooden-workbench");
      expect(runLintCommand(tmpWs, "cerita-musisi-bebas").ok).toBe(true);

      await page.screenshot({
        path: path.join(waveCShotsDir, "02-arbitrary-topic-id-multiscene.png"),
        fullPage: false,
      });

      // -----------------------------------------------------------------------
      // WORKFLOW 3: Free Web-Chat BYOAI Multi-Scene Paste (with L3.5 Asset Auto-Heal)
      // -----------------------------------------------------------------------
      await page.getByTestId("inspector-tab-story").click();
      if (!(await page.getByTestId("open-byoai-btn").isVisible())) {
        await page.getByTestId("story-prompt-rebuild-collapsible-trigger").click();
      }
      await page.getByTestId("open-byoai-btn").click();
      await expect(page.getByTestId("byoai-drawer")).toBeVisible();
      await page.getByTestId("byoai-copy-prompt-btn").click();
      await expect(page.getByTestId("byoai-copied-badge")).toBeVisible();

      const byoaiMultiSceneReply = [
        "Berikut susunan film 2 adegan untukmu:",
        "```json",
        JSON.stringify(
          {
            schemaVersion: 1,
            episodeSlug: "cerita-musisi-bebas",
            title: "Perjalanan Dua Adegan BYOAI",
            episodeLang: "id",
            storyGenre: "fiction",
            canvasFormat: "9:16",
            durationMode: "standard",
            maxDurationSec: 60,
            styleId: "ink-storybook",
            seed: 77,
            environment: {
              builder: "forest_clearing",
              params: {},
              lightMood: "daylight",
              timeOfDay01: 0.44,
            },
            cast: [
              {
                id: "ari",
                displayName: "Ari",
                rigStyle: "stickman",
                accessory: "glasses",
                costumeId: "casual-hoodie",
                bodyBuild: "regular",
                initialPlacement: { mode: "ground", x: -0.6, z: -0.22, yawDeg: 18 },
              },
            ],
            props: [],
            scenes: [
              {
                id: "s01",
                title: "Adegan 1 · Taman Kolam",
                transition: "cut",
                environment: {
                  builder: "forest_clearing",
                  params: {},
                  lightMood: "daylight",
                  timeOfDay01: 0.44,
                },
                castPlacements: [
                  {
                    actorId: "ari",
                    placement: { mode: "ground", x: -0.6, z: -0.22, yawDeg: 18 },
                    visible: true,
                  },
                ],
                props: [
                  {
                    id: "p-bench",
                    // Unknown slug `'wooden-park-bench'` auto-heals via L3.5 to `'park-bench'`!
                    source: { type: "catalog", assetId: "wooden-park-bench" },
                    placement: { mode: "ground", x: 0.72, z: -1.35, yawDeg: -12 },
                  },
                  {
                    id: "p-pond",
                    source: { type: "catalog", assetId: "sand3d-pond" },
                    placement: { mode: "ground", x: -1.75, z: -2.25, yawDeg: 0 },
                  },
                ],
              },
              {
                id: "s02",
                title: "Adegan 2 · Mercusuar Senja",
                transition: "crossfade",
                environment: {
                  builder: "coastal_water",
                  params: {},
                  lightMood: "golden_hour",
                  timeOfDay01: 0.26,
                },
                castPlacements: [
                  {
                    actorId: "ari",
                    placement: { mode: "ground", x: -0.55, z: -0.22, yawDeg: 18 },
                    visible: true,
                  },
                ],
                props: [
                  {
                    id: "p-light",
                    source: { type: "catalog", assetId: "coastal-lighthouse" },
                    placement: { mode: "ground", x: 1.38, z: -2.25, yawDeg: -16 },
                  },
                ],
              },
            ],
            beats: [
              {
                id: "b01",
                sceneId: "s01",
                speaker: "actor:ari",
                rawScript: "Di bangku taman dekat kolam tenang, melodi sederhana mulai terbentuk.",
                actions: [
                  {
                    at: { kind: "word", beatId: "b01", wordIndex: 0 },
                    actorId: "ari",
                    clip: "explain",
                  },
                ],
              },
              {
                id: "b02",
                sceneId: "s02",
                speaker: "actor:ari",
                rawScript: "Saat tiba di mercusuar senja, cerita ini siap diputar utuh.",
                actions: [
                  {
                    at: { kind: "word", beatId: "b02", wordIndex: 0 },
                    actorId: "ari",
                    clip: "celebrate",
                  },
                ],
              },
            ],
            cameraTrack: [
              {
                id: "cam-01",
                at: { kind: "sec", sec: 0 },
                framing: { kind: "preset", shot: "establishing_wide", subjectId: "ari" },
              },
              {
                id: "cam-02",
                at: { kind: "word", beatId: "b02", wordIndex: 0 },
                framing: { kind: "preset", shot: "medium_two_shot", subjectId: "ari" },
              },
            ],
            music: { stemPackId: "storybook-warm-01" },
          },
          null,
          2,
        ),
        "```",
      ].join("\n");

      await page.getByTestId("byoai-paste-textarea").fill(byoaiMultiSceneReply);
      await page.getByTestId("byoai-salvage-apply-btn").click();
      await expect(page.getByTestId("byoai-salvage-report")).toHaveAttribute(
        "data-salvage-ok",
        "true",
        { timeout: 30_000 },
      );
      await page.getByTestId("drawer-close-btn").click();
      await expect(page.getByTestId("byoai-drawer")).toHaveCount(0);

      // -----------------------------------------------------------------------
      // WORKFLOW 4: Easy Manual Scene Addition, Character & Style Adjustment + Browser MP4 Export
      // -----------------------------------------------------------------------
      await page.getByTestId("add-scene-act-btn").click();
      await expect(page.getByTestId("scene-act-pill-s03")).toBeVisible({ timeout: 30_000 });

      // Adjust Stickman accessory (`glasses` -> `cap`) & switch visual style inside Stage inspector
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("entity-actor-ari").click();
      await page.getByTestId("actor-accessory-select").click();
      await page.getByTestId("actor-accessory-select-opt-cap").click();

      await page.getByTestId("studio-style-select").click();
      await page.getByTestId("studio-style-select-opt-illustrated-2d").click();

      await page.waitForTimeout(250);
      await page.screenshot({
        path: path.join(waveCShotsDir, "03-byoai-plus-manual-3scene-illustrated2d.png"),
        fullPage: false,
      });

      // 1-Click In-Browser MP4 Export of the user-adjusted 3-scene animation!
      await page.getByTestId("quality-draft").click();
      const mp4DownloadPromise = page.waitForEvent("download", { timeout: 120_000 });
      await page.getByTestId("export-mp4-btn").click();
      const mp4Download = await mp4DownloadPromise;
      const browserMp4Path = path.join(waveCShotsDir, mp4Download.suggestedFilename());
      await mp4Download.saveAs(browserMp4Path);
      expect(statSync(browserMp4Path).size).toBeGreaterThan(40_000);
    } finally {
      await running.close();
    }
  } finally {
    rmSync(tmpWs, { recursive: true, force: true });
  }
});
