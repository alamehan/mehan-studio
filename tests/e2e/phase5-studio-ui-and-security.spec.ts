import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { gotoStudio } from "./support/gotoStudio.js";
import { pickPref } from "./support/prefs.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shotsDir = path.join(repoRoot, ".ops", "phase5-ui-shots");

test("Phase 5 Gate A: Closure CSRF isolation, HTTP 403/409 security boundaries, 0-reload camera gizmo drag & server-restart Undo persistence", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Security & server-restart test runs once");

  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-phase5-sec-"));
  try {
    const { createdStarterEpisode } = runInitCommand(tmpWorkspace);
    const epDir = path.join(tmpWorkspace, "episodes", createdStarterEpisode);
    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

    try {
      // Read raw HTML once from Node to know the boot CSRF secret, then verify DOM/window scrubs it
      const rawHtml = await (await fetch(running.url)).text();
      const csrfMatch = /<meta\s+name="ms-csrf"\s+content="([0-9a-f]{64})"/i.exec(rawHtml);
      expect(csrfMatch).not.toBeNull();
      const serverBootToken = csrfMatch![1]!;

      await gotoStudio(page, running.url);
      await expect(page.getByTestId("stage-container")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("history-cursor-badge")).toHaveText("1/1");

      // 1. Closure CSRF Isolation: `<meta name="ms-csrf">` removed & 0 leaks on `window` or DOM
      await expect(page.locator('meta[name="ms-csrf"]')).toHaveCount(0);
      const tokenLeakedInBrowser = await page.evaluate((secret) => {
        if (document.documentElement.innerHTML.includes(secret)) return true;
        for (const key of Object.keys(window)) {
          try {
            const val = (window as unknown as Record<string, unknown>)[key];
            if (typeof val === "string" && val.includes(secret)) return true;
          } catch {
            // Ignore cross-origin getter if any
          }
        }
        return false;
      }, serverBootToken);
      expect(tokenLeakedInBrowser).toBe(false);

      // 2. HTTP 403 & 409 RPC Security Assertions
      // 2a. Missing X-Studio-Token -> 403
      const noTokenRes = await fetch(`${running.url}/__studio/api/scene/patch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: createdStarterEpisode, operations: [] }),
      });
      expect(noTokenRes.status).toBe(403);

      // 2b. Foreign Origin header even WITH valid X-Studio-Token -> 403
      const foreignOriginRes = await fetch(`${running.url}/__studio/api/scene/patch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Token": serverBootToken,
          Origin: "https://evil-attacker.example",
        },
        body: JSON.stringify({ slug: createdStarterEpisode, operations: [] }),
      });
      expect(foreignOriginRes.status).toBe(403);

      // 2c. Path traversal `../` slug even WITH valid X-Studio-Token -> 403
      const traversalRes = await fetch(`${running.url}/__studio/api/scene/patch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Token": serverBootToken,
        },
        body: JSON.stringify({ slug: "../outside-secret", operations: [] }),
      });
      expect(traversalRes.status).toBe(403);

      // 2d. Non-commercial CC-BY-NC Voicebox model -> 403
      const ncVoiceRes = await fetch(`${running.url}/__studio/api/voicebox/synthesize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Token": serverBootToken,
        },
        body: JSON.stringify({ model: "gradium/phonon-40m-nc", text: "Test" }),
      });
      expect(ncVoiceRes.status).toBe(403);

      // 2e. Stale baseSha256 optimistic concurrency check -> 409 Conflict
      const staleShaRes = await fetch(`${running.url}/__studio/api/scene/patch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Token": serverBootToken,
        },
        body: JSON.stringify({
          slug: createdStarterEpisode,
          baseSha256: "0".repeat(64),
          operations: [{ path: "styleId", value: "ink-storybook" }],
        }),
      });
      expect(staleShaRes.status).toBe(409);

      // 3. Interactive Camera Gizmo Drag -> Updates scene.json + userLockedPaths + .history with 0 WebGL reloads
      await expect(page.getByTestId("stage-container")).toHaveAttribute(
        "data-webgl-mount-count",
        "1",
      );

      const gizmo = page.getByTestId("camera-gizmo-handle");
      const box = await gizmo.boundingBox();
      expect(box).not.toBeNull();
      const cx = box!.x + box!.width / 2;
      const cy = box!.y + box!.height / 2;

      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 54, cy - 26, { steps: 6 });
      await page.mouse.up();

      await expect(page.getByTestId("history-cursor-badge")).toHaveText("2/2");
      await expect(page.getByTestId("camera-locked-badge")).toBeVisible();
      await expect(page.getByTestId("stage-container")).toHaveAttribute(
        "data-webgl-mount-count",
        "1",
      );

      const diskSceneAfterDrag = JSON.parse(
        readFileSync(path.join(epDir, "scene.json"), "utf8"),
      );
      expect(diskSceneAfterDrag.cameraTrack[0].framing.kind).toBe("manual");
      expect(diskSceneAfterDrag.userLockedPaths).toContain("cameraTrack.0.framing");

      // 4. Object Selection + Sketch Annotation Pad -> Writes selection.json & .active-context.json
      //    (the starter film's own first actor, whatever the starter film is)
      const firstActorId = (diskSceneAfterDrag.cast as Array<{ id: string }>)[0]!.id;
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId(`entity-actor-${firstActorId}`).click();
      await expect(page.getByTestId(`entity-actor-${firstActorId}`)).toHaveClass(/is-active/);

      await page.getByTestId("stage-view-menu-trigger").click();

      await page.getByTestId("toggle-annotate-btn").click();
      await expect(page.getByTestId("annotation-pad-overlay")).toBeVisible();
      await page
        .getByTestId("annotation-note-input")
        .fill("Tighten warm rim light around the moss washer");
      await page.getByTestId("annotation-save-btn").click();
      await expect(page.getByTestId("annotation-pad-overlay")).toHaveCount(0);

      expect(existsSync(path.join(epDir, "selection.json"))).toBe(true);
      const savedSel = JSON.parse(readFileSync(path.join(epDir, "selection.json"), "utf8"));
      expect(savedSel.annotations[0].hitObjectIds).toEqual([firstActorId]);
      expect(savedSel.annotations[0].note).toContain("moss washer");
    } finally {
      await running.close();
    }

    // 5. Restart Studio Server on the SAME workspace and prove Undo cursor survives restart!
    const restarted = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });
    try {
      await gotoStudio(page, restarted.url);
      await expect(page.getByTestId("history-cursor-badge")).toHaveText("2/2");
      await expect(page.getByTestId("camera-locked-badge")).toBeVisible();

      await page.getByTestId("undo-btn").click();
      await expect(page.getByTestId("history-cursor-badge")).toHaveText("1/2");

      const restoredDiskScene = JSON.parse(
        readFileSync(path.join(epDir, "scene.json"), "utf8"),
      );
      expect(restoredDiskScene.userLockedPaths).not.toContain("cameraTrack.0.framing");
    } finally {
      await restarted.close();
    }
  } finally {
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});

test("Phase 5 Gate B: Bilingual 5-tab & BYOAI live salvage matrix (Desktop 1366x900 & Mobile 375x812, Light/Dark, EN/ID, 0px overflow & 0.00px hover shift)", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  mkdirSync(shotsDir, { recursive: true });
  const projectTag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";

  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), `ms-phase5-ui-${projectTag}-`));
  try {
    runInitCommand(tmpWorkspace);
    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

    try {
      await gotoStudio(page, running.url);
      await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 20_000 });

      const assertZeroHorizontalOverflow = async (label: string) => {
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Horizontal overflow detected on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
        ).toBeLessThanOrEqual(metrics.innerWidth);
      };

      // 1. Desktop 100dvh Zero-Outer-Scroll, Zero Rounded Scroller & 0.00px Hover Shift Proof
      if (projectTag === "desktop") {
        const outerScroll = await page.evaluate(() => ({
          scrollHeight: document.documentElement.scrollHeight,
          innerHeight: window.innerHeight,
        }));
        expect(outerScroll.scrollHeight).toBeLessThanOrEqual(outerScroll.innerHeight);

        const roundedScrollers = await page.evaluate(() => {
          const bad: string[] = [];
          for (const el of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
            const cs = getComputedStyle(el);
            if (
              (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
              el.scrollHeight > el.clientHeight + 2 &&
              cs.borderRadius !== "0px"
            ) {
              bad.push(`${el.tagName}.${el.className} (radius=${cs.borderRadius})`);
            }
          }
          return bad;
        });
        expect(roundedScrollers).toEqual([]);

        await page.getByTestId("story-prompt-rebuild-collapsible-trigger").click();
        const btn = page.getByTestId("build-film-btn");
        const beforeHover = await btn.evaluate((el) => {
          const h = el as HTMLElement;
          return {
            w: h.offsetWidth,
            h: h.offsetHeight,
            l: h.offsetLeft,
            t: h.offsetTop,
          };
        });
        await btn.hover();
        const duringHover = await btn.evaluate((el) => {
          const h = el as HTMLElement;
          return {
            w: h.offsetWidth,
            h: h.offsetHeight,
            l: h.offsetLeft,
            t: h.offsetTop,
          };
        });
        expect(duringHover).toEqual(beforeHover);
      }

      if (projectTag === "mobile") {
        const mobileStageBox = await page.getByTestId("stage-container").boundingBox();
        expect(mobileStageBox).not.toBeNull();
        expect(mobileStageBox!.height).toBeGreaterThanOrEqual(220);
      }

      // 1b. Exercise Active Visual Co-Director Camera Shot ChoiceTiles inside Stage inspector
      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("stage-camera-collapsible-trigger").click();
      await page.getByTestId("camera-shot-isometric_telephoto").click();
      await expect(page.getByTestId("camera-shot-isometric_telephoto")).toHaveAttribute(
        "aria-checked",
        "true",
      );

      // 2. Exercise Sound & Subtitles tab + Multi-Scene `+ Scene` button on Studio Tab
      await page.getByTestId("inspector-tab-sound").click();
      await expect(page.getByTestId("studio-music-stem-select")).toBeVisible();
      await page.getByTestId("inspector-tab-story").click();

      if (projectTag === "desktop") {
        const actPills = page.locator('[data-testid^="scene-act-pill-"]');
        const actsBefore = await actPills.count();
        await page.getByTestId("add-scene-act-btn").click();
        await expect(actPills).toHaveCount(actsBefore + 1, { timeout: 30_000 });
        await page.getByTestId("scene-act-pill-s01").click();
      }
      await page.evaluate(() => window.scrollTo(0, 0));

      // 3. Screenshot EN Light Studio + New Film Dialog + Unified Asset Library
      await assertZeroHorizontalOverflow(`${projectTag}-en-light-studio`);
      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-en-light-studio.png`),
        fullPage: false,
      });

      if (projectTag === "desktop") {
        await page.getByTestId("new-film-btn").click();
        await expect(page.getByTestId("new-film-dialog")).toBeVisible();
        await page.screenshot({
          path: path.join(shotsDir, "desktop-en-light-new-film-dialog.png"),
          fullPage: false,
        });
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("new-film-dialog")).toHaveCount(0);

        await page.getByTestId("tab-assets").click();
        await expect(page.getByTestId("panel-assets")).toBeVisible();
        await page.screenshot({
          path: path.join(shotsDir, "desktop-en-light-assets.png"),
          fullPage: false,
        });

        await page.getByTestId("tab-studio").click();
        await expect(page.getByTestId("panel-studio")).toBeVisible();
      }

      // 4. Walk both primary workspaces in EN Dark & verify hot StylePack swap + (i) Channel/System Dialog
      await pickPref(page, "theme", "dark");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await assertZeroHorizontalOverflow(`${projectTag}-en-dark-studio`);
      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-en-dark-studio.png`),
        fullPage: false,
      });

      await page.getByTestId("inspector-tab-stage").click();
      await page.getByTestId("studio-style-select").click();
      await page.getByTestId("studio-style-select-opt-ink-storybook").click();
      await assertZeroHorizontalOverflow(`${projectTag}-en-dark-stage-style`);

      await page.getByTestId("tab-assets").click();
      await expect(page.getByTestId("panel-assets")).toBeVisible();
      await assertZeroHorizontalOverflow(`${projectTag}-en-dark-assets`);

      if (projectTag === "desktop") {
        await page.getByTestId("studio-info-btn").click();
        await expect(page.getByTestId("studio-info-dialog")).toBeVisible();
        await page.getByTestId("info-system-status-collapsible-trigger").click();
        await expect(page.getByTestId("info-brand-name-input")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("studio-info-dialog")).toHaveCount(0);
      }

      // 5. Switch to Bahasa Indonesia (`ID`) across Light & Dark + exercise live BYOAI Drawer paste salvage
      await pickPref(page, "locale", "id");
      await expect(page.locator("html")).toHaveAttribute("lang", "id");

      for (const tab of [
        { btn: "tab-studio", panel: "panel-studio" },
        { btn: "tab-assets", panel: "panel-assets" },
      ] as const) {
        await page.getByTestId(tab.btn).click();
        await expect(page.getByTestId(tab.panel)).toBeVisible();
        await assertZeroHorizontalOverflow(`${projectTag}-id-dark-${tab.panel}`);
      }

      await page.getByTestId("tab-studio").click();
      await expect(page.getByTestId("panel-studio")).toBeVisible();
      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-id-dark-studio.png`),
        fullPage: false,
      });

      await pickPref(page, "theme", "light");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await assertZeroHorizontalOverflow(`${projectTag}-id-light-studio`);

      // JSON hand-over in ID Light: the Director's Desk opens on the scene stage file, and a
      // markdown-fenced partial reply with trailing commas is salvaged onto the film.
      await page.getByTestId("inspector-tab-story").click();
      if (!(await page.getByTestId("open-byoai-btn").isVisible())) {
        await page.getByTestId("story-prompt-rebuild-collapsible-trigger").click();
      }
      await page.getByTestId("open-byoai-btn").click();
      await expect(page.getByTestId("directors-desk")).toBeVisible();
      await expect(page.getByTestId("pipeline-paste-textarea")).toBeVisible();
      await expect(page.getByTestId("pipeline-stage-card-scene")).toHaveAttribute("aria-selected", "true");
      await assertZeroHorizontalOverflow(`${projectTag}-id-light-byoai`);

      const fencedPaste = [
        "Berikut revisi adegan dari AI web gratis:",
        "```json",
        "{",
        '  "styleId": "pixel-diorama",',
        '  "beats": [',
        "    {",
        '      "id": "b01",',
        '      "sceneId": "s01",',
        '      "speaker": "narrator",',
        '      "rawScript": "Di tepi danau pada tahun [[2026|dua ribu dua puluh enam]] mesin cuci berlumut mekar penuh cahaya.",',
        "    },",
        "  ],",
        "}",
        "```",
      ].join("\n");

      await page.getByTestId("pipeline-paste-textarea").fill(fencedPaste);
      await page.getByTestId("pipeline-import-reply-btn").click();
      const salvaged = page.getByTestId("pipeline-import-success");
      await expect(salvaged).toBeVisible({ timeout: 20_000 });
      await expect(salvaged).toHaveAttribute("data-salvage-layers", /L1:strip-fences-and-prose/);
      await expect(salvaged).toHaveAttribute("data-salvage-layers", /L3:repair-commas-and-truncation/);
      await assertZeroHorizontalOverflow(`${projectTag}-id-light-byoai-applied`);

      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-id-light-byoai.png`),
        fullPage: false,
      });

      await page.getByTestId("tab-studio").click();
      await expect(page.getByTestId("panel-studio")).toBeVisible();
    } finally {
      await running.close();
    }
  } finally {
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});

test("Phase 5 Gate C: tfscene:1 2.5D motion EmptyState hero renders cleanly on blank workspace in Light & Dark", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Empty-state visual proof runs once");
  mkdirSync(shotsDir, { recursive: true });

  const blankWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-phase5-empty-"));
  try {
    const running = await startStudioServer({ workspaceDir: blankWorkspace, port: 0 });
    // Clear auto-seeded showcase episodes after boot to verify the zero-episode EmptyState hero
    rmSync(path.join(blankWorkspace, "episodes"), { recursive: true, force: true });
    mkdirSync(path.join(blankWorkspace, "episodes"), { recursive: true });
    try {
      await gotoStudio(page, running.url);
      await expect(page.getByTestId("panel-studio-empty")).toBeVisible();
      await page.screenshot({
        path: path.join(shotsDir, "desktop-en-light-empty-state.png"),
        fullPage: false,
      });

      await pickPref(page, "theme", "dark");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.screenshot({
        path: path.join(shotsDir, "desktop-en-dark-empty-state.png"),
        fullPage: false,
      });
    } finally {
      await running.close();
    }
  } finally {
    rmSync(blankWorkspace, { recursive: true, force: true });
  }
});
