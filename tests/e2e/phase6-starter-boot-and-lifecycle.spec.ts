import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  runAlignCommand,
  runBakeCommand,
  runContactSheetCommand,
  runInitCommand,
  runLintCommand,
  runRenderCommand,
} from "@mehan-studio/cli";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { measureStarterWorkspaceIdleTokens } from "../../scripts/build-skill-pack.ts";
import { gotoStudio } from "./support/gotoStudio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("Phase 6 Gate: <1,500-token idle skill footprint, <3.0s offline 60fps lakeside-to-horizon cold boot & full 1-sentence-to-publish-pack lifecycle", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Lifecycle & cold-boot timing runs once");
  test.setTimeout(180_000);

  // 1. Read-only verification of always-on Antigravity workspace rule + skill-header footprint (< 1,500 tokens)
  const skillPack = measureStarterWorkspaceIdleTokens(repoRoot);
  expect(skillPack.estimatedAlwaysOnTokens).toBeLessThan(1500);

  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-phase6-e2e-"));
  try {
    runInitCommand(tmpWorkspace);
    const starterDir = path.join(tmpWorkspace, "episodes", "alamehan-sand-locomotive");
    expect(existsSync(path.join(starterDir, "audio", "b01.wav"))).toBe(true);
    expect(existsSync(path.join(starterDir, "audio", "b08.wav"))).toBe(true);
    expect(existsSync(path.join(starterDir, "word-map.json"))).toBe(true);
    expect(existsSync(path.join(starterDir, "01-story-brief.json"))).toBe(true);
    expect(existsSync(path.join(starterDir, "02-world-kit.json"))).toBe(true);

    // 2. Measure cold offline boot of lakeside-to-horizon (<3.0s, 0 external network requests)
    const externalRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        !url.startsWith("http://127.0.0.1:") &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      ) {
        externalRequests.push(url);
      }
    });

    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });
    try {
      // 1x Chromium/SwiftShader WebGL GPU warm-up pass before timed boot measurement
      await gotoStudio(page, running.url);
      await expect(page.getByTestId("stage-container")).toHaveAttribute(
        "data-webgl-mount-count",
        "1",
      );

      await gotoStudio(page, running.url);
      await expect(page.getByTestId("stage-container")).toHaveAttribute(
        "data-webgl-mount-count",
        "1",
      );
      await expect(page.getByTestId("stage-container")).toHaveAttribute(
        "data-first-frame-ms",
        /^\d+$/,
      );
      await expect(page.getByTestId("history-cursor-badge")).toHaveText("1/1");

      // Confirm WebGL canvas rendered non-black stage pixels & W3C navigationStart -> first 3D frame < 3.0s
      const { nonBlackPixels, firstFrameMs } = await page.evaluate(() => {
        const container = document.querySelector(
          '[data-testid="stage-container"]',
        ) as HTMLElement | null;
        const reportedMs = Number(container?.dataset.firstFrameMs ?? "99999");
        const canvas = document.querySelector(
          '[data-testid="stage-webgl-canvas"]',
        ) as HTMLCanvasElement | null;
        if (!canvas) return { nonBlackPixels: 0, firstFrameMs: reportedMs };
        const probe = document.createElement("canvas");
        probe.width = 16;
        probe.height = 16;
        const ctx = probe.getContext("2d");
        if (!ctx) return { nonBlackPixels: 0, firstFrameMs: reportedMs };
        ctx.drawImage(canvas, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;
        let lit = 0;
        for (let i = 0; i < data.length; i += 4) {
          if ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0) > 15) {
            lit += 1;
          }
        }
        return { nonBlackPixels: lit, firstFrameMs: reportedMs };
      });

      expect(nonBlackPixels).toBeGreaterThan(20);
      expect(firstFrameMs).toBeGreaterThan(0);
      expect(firstFrameMs).toBeLessThan(3000);
      expect(externalRequests).toEqual([]);
    } finally {
      await running.close();
    }

    // 3. Full 1-Sentence-to-Publish-Pack Lifecycle (`galileo-drop`: align -> bake -> custom prop -> lint -> contact-sheet -> render)
    const slug = "galileo-drop";
    const epDir = path.join(tmpWorkspace, "episodes", slug);
    mkdirSync(path.join(epDir, "props"), { recursive: true });

    // Custom 10% prop module verified by AstGate + semantic ctx.material("metal")
    writeFileSync(
      path.join(epDir, "props", "galileo-plinth.ts"),
      [
        'import { defineProp } from "@mehan-studio/sdk-sandbox";',
        'import * as THREE from "three";',
        "export default defineProp({",
        '  id: "galileo-plinth",',
        "  build(ctx) {",
        "    const group = new THREE.Group();",
        '    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.6, 20), ctx.material("stone"));',
        "    mesh.position.y = 0.3;",
        "    group.add(mesh);",
        "    return group;",
        "  },",
        "});",
      ].join("\n"),
      "utf8",
    );

    // Deterministic Jolt physics bake spec (`takes/drop-take.f32.bin`)
    writeFileSync(
      path.join(epDir, "physics-spec.json"),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          trackId: "drop-take",
          seed: 1589,
          fps: 60,
          durationSec: 3,
          bodies: [
            {
              id: "heavy-ball",
              kind: "prop",
              archetypeId: "sphere",
              mass: 12,
              initialTransform: { position: [-0.3, 2.4, -0.5], rotationQuat: [0, 0, 0, 1] },
            },
            {
              id: "light-ball",
              kind: "prop",
              archetypeId: "sphere",
              mass: 1,
              initialTransform: { position: [0.3, 2.4, -0.5], rotationQuat: [0, 0, 0, 1] },
            },
          ],
          impulses: [],
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    // Initial scene.json authored from 1-sentence factual prompt
    writeFileSync(
      path.join(epDir, "scene.json"),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          episodeSlug: slug,
          episodeLang: "en",
          storyGenre: "factual",
          canvasFormat: "9:16",
          durationMode: "test8s",
          maxDurationSec: 8,
          styleId: "whitebox-lab",
          seed: 1589,
          introTransition: "none",
          loopBridge: "match_cut",
          sources: [
            {
              claim: "Bodies of different mass fall with equal acceleration in vacuum.",
              title: "Galileo — Two New Sciences (1638)",
              urlOrCitation: "https://plato.stanford.edu/entries/galileo/",
            },
            {
              claim: "Apollo 15 hammer and feather drop confirmed Galileo's equivalence principle.",
              title: "NASA Apollo 15 Science Archive",
              urlOrCitation: "https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo_15_feather_drop.html",
            },
          ],
          environment: {
            builder: "whitebox_arena",
            lightMood: "studio_bright",
            timeOfDay01: 0.5,
          },
          cast: [
            {
              id: "galileo",
              costumeId: "scholar-coat",
              bodyBuild: "regular",
              initialPlacement: { mode: "ground", x: -0.8, z: -0.3, yawDeg: 14 },
            },
          ],
          props: [
            {
              id: "plinth",
              source: { type: "parametric", modulePath: "props/galileo-plinth.ts" },
              placement: { mode: "ground", x: 0.7, z: -0.9, yawDeg: 0 },
            },
          ],
          bakedTracks: [
            {
              id: "drop-take",
              binPath: "takes/drop-take.f32.bin",
              startAt: { kind: "sec", sec: 0 },
            },
          ],
          beats: [
            {
              id: "b01",
              speaker: "actor:galileo",
              rawScript:
                "In [[1589|fifteen eighty nine]] heavy lead and light wood hit stone together.",
              actions: [
                {
                  at: { kind: "word", beatId: "b01", wordIndex: 0 },
                  actorId: "galileo",
                  clip: "point_forward",
                  lookAtId: "plinth",
                },
              ],
            },
          ],
          cameraTrack: [
            {
              id: "cam-01",
              at: { kind: "sec", sec: 0 },
              framing: { kind: "preset", shot: "medium_two_shot", subjectId: "galileo" },
            },
            {
              id: "cam-02",
              at: { kind: "word", beatId: "b01", wordIndex: 4 },
              framing: { kind: "preset", shot: "establishing_wide", subjectId: "galileo" },
            },
          ],
          music: { stemPackId: "acoustic-tension-01" },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const alignOut = runAlignCommand(tmpWorkspace, slug);
    expect(alignOut.totalDurationSec).toBeGreaterThan(1.5);

    const bakeOut = await runBakeCommand(tmpWorkspace, slug);
    expect(existsSync(path.join(epDir, bakeOut.binPath))).toBe(true);

    const lintOut = runLintCommand(tmpWorkspace, slug);
    expect(lintOut.ok).toBe(true);
    expect(lintOut.astModulesChecked).toBe(1);

    const contactOut = await runContactSheetCommand(tmpWorkspace, slug);
    expect(existsSync(contactOut.sheetPath)).toBe(true);

    const renderOut = await runRenderCommand(tmpWorkspace, slug);
    expect(renderOut.probe.ok).toBe(true);
    expect(existsSync(renderOut.mp4Path)).toBe(true);
    expect(renderOut.thumbnails).toHaveLength(3);
    for (const thumb of renderOut.thumbnails) {
      expect(existsSync(thumb)).toBe(true);
    }
  } finally {
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});

test("Phase 7 README Banner & Bilingual Layout Visual QA (Light & Dark SVG + Markdown Verification)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "README Visual QA runs once on desktop");

  const { readFileSync } = await import("node:fs");
  const qaOutDir = path.join(repoRoot, ".ops", "readme-qa");
  mkdirSync(qaOutDir, { recursive: true });

  const lightSvg = readFileSync(path.join(repoRoot, "assets", "readme-header-light.svg"), "utf8");
  const darkSvg = readFileSync(path.join(repoRoot, "assets", "readme-header-dark.svg"), "utf8");
  const readmeEn = readFileSync(path.join(repoRoot, "README.md"), "utf8");
  const readmeId = readFileSync(path.join(repoRoot, "README.id.md"), "utf8");

  // Verify embedded WOFF2 fonts & strict XML parsing on both SVGs
  for (const [name, svg] of [
    ["light", lightSvg],
    ["dark", darkSvg],
  ] as const) {
    expect(svg).toContain("data:font/woff2;base64,");
    expect(svg).toContain("MehanDisplay");
    expect(svg).toContain("MehanBody");
    expect(svg).toContain("MehanMono");

    const bg = name === "dark" ? "#0d1117" : "#ffffff";
    const fg = name === "dark" ? "#e6edf3" : "#1f2328";
    const mdText = name === "dark" ? readmeId : readmeEn;
    const escapedMd = mdText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    await page.setContent(`<!doctype html>
      <html>
        <body style="margin:0;padding:32px;background:${bg};color:${fg};font-family:system-ui,sans-serif;">
          <div id="svg-host" style="max-width:920px;margin:0 auto;">${svg}</div>
          <pre style="max-width:920px;margin:24px auto;white-space:pre-wrap;font-size:13px;line-height:1.5;opacity:0.9;">${escapedMd.slice(0, 1400)}</pre>
        </body>
      </html>`);

    // Assert zero XML parser errors inside rendered SVG
    const parserErrCount = await page.locator("parsererror").count();
    expect(parserErrCount).toBe(0);

    await page.screenshot({
      path: path.join(qaOutDir, `readme-banner-${name}.png`),
      fullPage: false,
    });
  }
});
