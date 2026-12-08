import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  probeMp4File,
  renderEpisodeContactSheet,
  renderEpisodeToPublishPack,
  renderStylePackPreviews,
  runBakeCommand,
  runInitCommand,
  saveEpisodeSceneWithHistory,
} from "@mehan-studio/cli";
import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import { expect, test } from "@playwright/test";
import * as esbuild from "esbuild";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test.describe.configure({ mode: "parallel" });

test("Phase 4 Gate 1: 60s 60fps (3,600-frame 1080x1920) X-Write-Offset MP4 export (<600 MB RSS), 3x3 contact-sheet & style previews", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Heavy 3,600-frame WebCodecs soak runs once");
  test.setTimeout(300_000);

  const tempWs = mkdtempSync(path.join(os.tmpdir(), "ms-phase4-render-"));

  try {
    // 1. Initialize workspace and create a full 60.0s (3,600-frame @ 60fps, 1080x1920) episode + Jolt bake
    runInitCommand(tempWs);
    const slug = "soak-60s-nobel";
    const epDir = path.join(tempWs, "episodes", slug);
    mkdirSync(epDir, { recursive: true });

    writeFileSync(
      path.join(epDir, "physics-spec.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          trackId: "shatter-01",
          seed: 99,
          fps: 60,
          durationSec: 3.0,
          bodies: [
            {
              id: "pane",
              kind: "glass_pane",
              archetypeId: "case",
              mass: 1.0,
              dimensions: [0.9, 0.9, 0.05],
              initialTransform: { position: [0.6, 1.2, -0.8], rotationDeg: [0, 0, 0] },
            },
          ],
          impulses: [{ atSec: 0.1, targetId: "pane", impulseVec3: [0, 1.5, 2.2] }],
        },
        null,
        2,
      ),
      "utf8",
    );
    await runBakeCommand(tempWs, slug);

    // Construct a 60.0s episode (`simulation_take` with continuous camera orbit + MehanRig + Jolt track + captions)
    // Using exact 60.00s word-map so totalFrames === 3,600 at 60fps!
    const scene60s = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: slug,
      episodeLang: "en",
      storyGenre: "promo" as const,
      canvasFormat: "9:16" as const,
      durationMode: "standard" as const,
      maxDurationSec: 90,
      styleId: "cinema-3d",
      seed: 1940,
      introTransition: "clay_drop" as const,
      loopBridge: "whip_pan" as const,
      sources: [],
      environment: { builder: "interior_room" as const, params: {}, lightMood: "tense_lab" as const, timeOfDay01: 0.35 },
      cast: [
        {
          id: "hevesy",
          costumeId: "lab-coat-1940",
          bodyBuild: "regular",
          initialPlacement: { mode: "ground", x: -0.75, z: -0.2, yawDeg: 18 },
        },
      ],
      props: [
        {
          id: "bench",
          source: { type: "catalog", assetId: "wooden-workbench" },
          placement: { mode: "ground", x: 0.65, z: -1.1, yawDeg: -14 },
        },
        {
          id: "jar",
          source: { type: "catalog" as const, assetId: "aqua-regia-jar" },
          placement: { mode: "surface" as const, targetId: "bench", align: "center" as const, offsetXZ: [0, 0] as [number, number] },
        },
      ],
      bakedTracks: [
        { id: "shatter-01", binPath: "takes/shatter-01.f32.bin", startAt: { kind: "sec" as const, sec: 0.5 } },
      ],
      beats: [
        {
          id: "b01",
          speaker: "actor:hevesy",
          rawScript:
            "Sixty second full resolution streaming WebCodecs endurance proof with hardware encoding and zero memory bloat.",
          fallbackDurationSec: 59.75,
          actions: [
            { at: { kind: "sec" as const, sec: 0 }, actorId: "hevesy", clip: "walk" },
          ],
          hudOverlays: [],
          sfxCues: [{ at: { kind: "sec" as const, sec: 0.5 }, sfxId: "glass-shatter", gainDb: -2 }],
        },
      ],
      cameraTrack: Array.from({ length: 12 }, (_, idx) => ({
        id: `cam-${idx}`,
        at: { kind: "sec" as const, sec: idx * 5 },
        framing: {
          kind: "preset" as const,
          shot: idx % 2 === 0 ? ("medium_two_shot" as const) : ("low_angle_close_up" as const),
          subjectId: "hevesy",
          orbitDeg: -35 + idx * 7,
          fovDeg: 38,
        },
        shakePreset: "handheld_subtle" as const,
      })),
      music: { stemPackId: "acoustic-tension-01" },
      userLockedPaths: [],
    });
    saveEpisodeSceneWithHistory(epDir, scene60s);

    // Pre-seed a 60.00s word-map + align audio so exact 3,600 frames are rendered
    const { ensureEpisodeAudioAndAlignment } = await import("@mehan-studio/cli");
    writeFileSync(
      path.join(epDir, "word-map.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          episodeSlug: slug,
          totalDurationSec: 60.0,
          beats: [
            {
              beatId: "b01",
              speaker: "actor:hevesy",
              startSec: 0,
              endSec: 59.8,
              words: [
                {
                  index: 0,
                  display: "Mehan Studio 60s Soak",
                  spoken: "Mehan Studio",
                  spokenWordCount: 2,
                  startSec: 0.2,
                  endSec: 4.5,
                },
              ],
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );
    // Remove master-mix.wav if any so ensureEpisodeAudioAndAlignment generates a 60.0s -14 LUFS master WAV
    const { encodeWavStereo16, renderOfflineMix, synthesizeDeterministicDraftSpeech } = await import("@mehan-studio/pipeline");
    const voice = synthesizeDeterministicDraftSpeech({ rawScript: scene60s.beats[0]!.rawScript });
    const wm60 = JSON.parse(await (await import("node:fs/promises")).readFile(path.join(epDir, "word-map.json"), "utf8"));
    const mix60 = renderOfflineMix({
      scene: scene60s,
      wordMap: wm60,
      voiceClips: [{ beatId: "b01", startSec: 0.2, audio: voice }],
      sampleRate: 48000,
      targetLufs: -14.0,
    });
    mkdirSync(path.join(epDir, "audio"), { recursive: true });
    writeFileSync(path.join(epDir, "audio", "master-mix.wav"), encodeWavStereo16(mix60.master));
    ensureEpisodeAudioAndAlignment(epDir, scene60s);

    // Execute full 3,600-frame (60s @ 60fps, 1080x1920) streaming render!
    const renderRes = await renderEpisodeToPublishPack({
      workspaceDir: tempWs,
      episodeSlug: slug,
      fps: 60,
      quality: "draft",
    });

    expect(renderRes.totalFrames).toBe(3600);
    expect(renderRes.peakNodeRssMb).toBeLessThan(600);
    expect(renderRes.backwardHeaderSeeks).toBeGreaterThanOrEqual(1);
    expect(renderRes.probe.ok).toBe(true);
    expect(renderRes.probe.widthPx).toBe(1080);
    expect(renderRes.probe.heightPx).toBe(1920);
    expect(renderRes.probe.avDeltaMs).toBeLessThan(26);
    expect(existsSync(renderRes.mp4Path)).toBe(true);
    expect(renderRes.thumbnails).toHaveLength(3);

    // Verify 3x3 contact-sheet & style previews (`mstudio preview-styles`)
    const sheetRes = await renderEpisodeContactSheet({ workspaceDir: tempWs, episodeSlug: slug });
    expect(existsSync(sheetRes.sheetPath)).toBe(true);
    expect(sheetRes.timestampsSec).toHaveLength(9);

    const previewsDir = path.join(repoRoot, "packages", "styles", "previews");
    const previewFiles = await renderStylePackPreviews(previewsDir);
    expect(previewFiles).toHaveLength(5);
  } finally {
    rmSync(tempWs, { recursive: true, force: true });
  }
});

test("Phase 4 Gate 2: Standalone Mp4Probe Black-Flash & Frozen-Frame physical decode rejection", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Mp4Probe corrupt-video decode runs once");
  test.setTimeout(120_000);

  const tempWs = mkdtempSync(path.join(os.tmpdir(), "ms-phase4-probe-"));
  try {
    // Falsifiable Gate 2: Encode standalone corrupt MP4s (2 black frames & 10 frozen frames)
    // and prove standalone `probeMp4File` physically decodes and rejects BOTH!
    const mbBundle = await esbuild.build({
      stdin: {
        contents: `import * as MB from "mediabunny"; window.MB = MB;`,
        resolveDir: repoRoot,
        loader: "ts",
      },
      bundle: true,
      format: "iife",
      platform: "browser",
      write: false,
    });

    const srv = http.createServer((req, res) => {
      if (req.url === "/mb.js") {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(mbBundle.outputFiles[0]!.text);
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!doctype html><html><body><canvas id="c" width="1080" height="1920"></canvas><script src="/mb.js"></script></body></html>`);
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const srvPort = (srv.address() as AddressInfo).port;

    try {
      await page.goto(`http://127.0.0.1:${srvPort}/`, { waitUntil: "load" });

      const buildCorruptMp4Base64 = async (mode: "black" | "frozen") => {
        return page.evaluate(async (injectMode) => {
          const MB = (window as any).MB;
          const target = new MB.BufferTarget();
          const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target });
          const canvas = document.getElementById("c") as HTMLCanvasElement;
          const ctx = canvas.getContext("2d")!;
          const vCodec = (await MB.canEncodeVideo("avc", { width: 1080, height: 1920 })) ? "avc" : "vp9";
          const aCodec = (await MB.canEncodeAudio("aac", { sampleRate: 48000, numberOfChannels: 2 })) ? "aac" : "opus";
          const vSource = new MB.CanvasSource(canvas, { codec: vCodec, quality: MB.QUALITY_MEDIUM, keyFrameInterval: 0.5 });
          const aSource = new MB.AudioBufferSource({ codec: aCodec, quality: MB.QUALITY_MEDIUM });
          output.addVideoTrack(vSource, { frameRate: 30 });
          output.addAudioTrack(aSource);
          await output.start();

          const ac = new OfflineAudioContext(2, 48000, 48000);
          const ab = ac.createBuffer(2, 48000, 48000);
          await aSource.add(ab);

          for (let f = 0; f < 30; f++) {
            if (injectMode === "black" && (f === 10 || f === 11)) {
              ctx.fillStyle = "#000000";
              ctx.fillRect(0, 0, 1080, 1920);
            } else if (injectMode === "frozen" && f >= 5 && f <= 16) {
              ctx.fillStyle = "#2563eb";
              ctx.fillRect(0, 0, 1080, 1920);
            } else {
              ctx.fillStyle = `hsl(${(f * 23) % 360}, 70%, 45%)`;
              ctx.fillRect(0, 0, 1080, 1920);
              ctx.fillStyle = "#ffffff";
              ctx.fillRect((f * 35) % 800, (f * 50) % 1500, 220, 220);
            }
            await vSource.add(f / 30, 1 / 30);
          }
          await output.finalize();

          const u8 = new Uint8Array(target.buffer);
          let bin = "";
          for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]!);
          return btoa(bin);
        }, mode);
      };

      const blackMp4Path = path.join(tempWs, "injected-black.mp4");
      writeFileSync(blackMp4Path, Buffer.from(await buildCorruptMp4Base64("black"), "base64"));
      const blackProbe = await probeMp4File({
        mp4Path: blackMp4Path,
        canvasFormat: "9:16",
        expectedDurationSec: 1.0,
        fps: 30,
      });
      expect(blackProbe.ok).toBe(false);
      expect(blackProbe.failedChecks.some((c) => c.startsWith("BLACK_FLASH_DETECTED"))).toBe(true);

      const frozenMp4Path = path.join(tempWs, "injected-frozen.mp4");
      writeFileSync(frozenMp4Path, Buffer.from(await buildCorruptMp4Base64("frozen"), "base64"));
      const frozenProbe = await probeMp4File({
        mp4Path: frozenMp4Path,
        canvasFormat: "9:16",
        expectedDurationSec: 1.0,
        fps: 30,
      });
      expect(frozenProbe.ok).toBe(false);
      expect(frozenProbe.failedChecks.some((c) => c.startsWith("FROZEN_SPAN_DETECTED"))).toBe(true);
    } finally {
      srv.close();
    }
  } finally {
    rmSync(tempWs, { recursive: true, force: true });
  }
});
