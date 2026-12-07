import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import * as esbuild from "esbuild";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("Phase 2 Gate: Out-of-order renderAt(t) pixel SHA-256 determinism, 4 StylePack visual parity & 0 WebGL memory leaks", async ({
  page,
}, testInfo) => {
  // Only run heavy WebGL determinism test once on desktop-chromium project
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop WebGL harness runs once");

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import * as Engine from "@mehan-studio/engine";
        import * as Styles from "@mehan-studio/styles";
        import * as Schema from "@mehan-studio/schema";
        import * as Sdk from "@mehan-studio/sdk-sandbox";
        import * as THREE from "three";
        window.__MS = { Engine, Styles, Schema, Sdk, THREE };
      `,
      resolveDir: repoRoot,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
  });
  const bundleJs = bundle.outputFiles[0]!.text;

  const server = http.createServer((req, res) => {
    if (req.url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundleJs);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body style="margin:0;background:#0b0f19;display:grid;place-items:center;">
      <canvas id="stage" width="540" height="960" style="width:360px;height:640px;"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  try {
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    // Mount complete episode combining MehanRig + CSG room + defineProp + defineBeat + MSTK TakePlayer
    await page.evaluate(() => {
      const { Engine, Schema, Sdk, THREE } = (window as unknown as { __MS: Record<string, any> }).__MS;
      const canvas = document.getElementById("stage") as HTMLCanvasElement;
      const stage = new Engine.StageRuntime({ canvas, quality: "ultra" });

      // Custom style-portable prop using ctx.material(role)
      const customVialProp = Sdk.defineProp({
        id: "custom-vial",
        build(ctx: any) {
          const g = new THREE.Group();
          const glass = new THREE.Mesh(
            ctx.track(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 18)),
            ctx.material("glass"),
          );
          glass.position.y = 0.17;
          const glow = new THREE.Mesh(
            ctx.track(new THREE.SphereGeometry(0.075, 14, 12)),
            ctx.material("liquid"),
          );
          glow.position.y = 0.14;
          g.add(glass, glow);
          return g;
        },
        update(t: number, ctx: any, root: any) {
          root.rotation.y = t * 1.2 + ctx.rand(0) * 0.2;
        },
      });

      // Custom beat VFX ring using ctx.material("emissive")
      const customPulseBeat = Sdk.defineBeat({
        id: "b01",
        build(ctx: any) {
          const g = new THREE.Group();
          const ring = new THREE.Mesh(
            ctx.track(new THREE.TorusGeometry(0.45, 0.025, 12, 32)),
            ctx.material("emissive"),
          );
          ring.rotation.x = Math.PI * 0.5;
          ring.position.set(0.8, 0.9, -1.1);
          g.add(ring);
          return g;
        },
        update(_globalT: number, localT: number, _ctx: any, root: any) {
          const s = 1 + Math.sin(localT * 3.0) * 0.15;
          root.scale.setScalar(s);
        },
      });

      // Baked MSTK simulation track (falling shard)
      const frameCount = 1200;
      const entities = [
        { id: "shard-01", kind: "glass_shard", archetypeId: "pane", dimensions: [0.18, 0.18, 0.04] },
      ];
      const frames = new Float32Array(frameCount * 7);
      for (let f = 0; f < frameCount; f++) {
        const base = f * 7;
        const sec = f / 60;
        frames[base] = -0.6 + Math.sin(sec * 2) * 0.2;
        frames[base + 1] = 0.3 + Math.abs(Math.cos(sec * 3)) * 0.8;
        frames[base + 2] = -0.8;
        frames[base + 3] = 0;
        frames[base + 4] = Math.sin(sec);
        frames[base + 5] = 0;
        frames[base + 6] = Math.cos(sec);
      }
      const mstk = Schema.decodeTakeBuffer(
        Schema.encodeTakeBuffer({ fps: 60, frameCount, entities, frames }),
      );

      const rawScript =
        "In [[1940|nineteen forty]] George de Hevesy dissolved golden Nobel medals inside [[HCl : HNO3|hydrochloric and nitric acid]].";
      const spokenTokens = Schema.parseDualTokenScript(rawScript).flatMap((s: any) => s.spokenTokens);
      const alignedTimings = spokenTokens.map((w: string, idx: number) => ({
        word: w,
        startSec: idx * 0.48,
        endSec: idx * 0.48 + 0.44,
      }));
      const words = Schema.mapSpokenToDisplaySegments(rawScript, alignedTimings);
      const wordMap = {
        schemaVersion: 1,
        episodeSlug: "nobel-stage-proof",
        totalDurationSec: 20,
        beats: [
          { beatId: "b01", speaker: "actor:hevesy", startSec: 0, endSec: 20, words },
        ],
      };

      const scene = {
        schemaVersion: 1,
        episodeSlug: "nobel-stage-proof",
        episodeLang: "en",
        storyGenre: "fiction",
        canvasFormat: "9:16",
        styleId: "cinema-3d",
        seed: 77,
        introTransition: "clay_drop",
        environment: { builder: "interior_room", lightMood: "tense_lab", timeOfDay01: 0.35 },
        cast: [
          {
            id: "hevesy",
            costumeId: "lab-coat-1940",
            bodyBuild: "regular",
            initialPlacement: { mode: "ground", x: -0.42, z: -0.5, yawDeg: 18 },
          },
        ],
        props: [
          {
            id: "bench",
            source: { type: "catalog", assetId: "wooden-workbench" },
            placement: { mode: "ground", x: 0.55, z: -0.85, yawDeg: -14 },
          },
          {
            id: "vial",
            source: { type: "parametric", modulePath: "props/custom-vial.ts" },
            placement: { mode: "surface", targetId: "bench", align: "center" },
          },
        ],
        bakedTracks: [
          { id: "shatter", binPath: "takes/shatter.f32.bin", startAt: { kind: "sec", sec: 0 } },
        ],
        beats: [
          {
            id: "b01",
            speaker: "actor:hevesy",
            rawScript,
            customBeatModule: "beats/pulse.ts",
            actions: [
              { at: { kind: "sec", sec: 1.0 }, actorId: "hevesy", clip: "anxious_glance", lookAtId: "vial" },
            ],
          },
        ],
        cameraTrack: [
          {
            id: "c1",
            at: { kind: "sec", sec: 0 },
            framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy", orbitDeg: 12 },
          },
          {
            id: "c2",
            at: { kind: "sec", sec: 12 },
            framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy", orbitDeg: -15 },
          },
        ],
        music: { stemPackId: "acoustic-tension-01" },
      };

      stage.loadEpisode({
        scene,
        wordMap,
        customProps: new Map([["props/custom-vial.ts", customVialProp]]),
        customBeats: new Map([["beats/pulse.ts", customPulseBeat]]),
        bakedTracks: new Map([["shatter", mstk]]),
      });

      // Downscale render canvas to 540x960 for fast readPixels hashing
      stage.resize(540, 960);
      (window as unknown as { __stage: any }).__stage = stage;
    });

    const shotsDir = path.join(repoRoot, ".ops", "phase2-style-shots");
    mkdirSync(shotsDir, { recursive: true });

    const styleIds = [
      "cinema-3d",
      "illustrated-2d",
      "ink-storybook",
      "pixel-diorama",
      "whitebox-lab",
    ] as const;
    const styleHashesAt450 = new Set<string>();

    for (const styleId of styleIds) {
      const hashes = await page.evaluate(async (sid) => {
        const stage = (window as unknown as { __stage: any }).__stage;
        stage.setStyle(sid);

        const readCanvasRgbaBase64 = (): string => {
          const gl = stage.renderer.getContext() as WebGL2RenderingContext;
          const w = stage.canvas.width;
          const h = stage.canvas.height;
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          // FNV-1a + chunk digest in browser for fast deterministic comparison
          let h1 = 0x811c9dc5;
          let h2 = 0x01000193;
          for (let i = 0; i < pixels.length; i += 1) {
            h1 ^= pixels[i]!;
            h1 = Math.imul(h1, 0x01000193);
            h2 ^= pixels[pixels.length - 1 - i]!;
            h2 = Math.imul(h2, 0x85ebca6b);
          }
          return `${(h1 >>> 0).toString(16).padStart(8, "0")}-${(h2 >>> 0).toString(16).padStart(8, "0")}`;
        };

        stage.renderAt(4.5);
        const hashFirst450 = readCanvasRgbaBase64();
        const dataUrl450 = stage.canvas.toDataURL("image/png");

        stage.renderAt(16.8);
        const hashAt1680 = readCanvasRgbaBase64();

        // Seek backward out-of-order to 4.50s -> MUST match hashFirst450 bit-for-bit!
        stage.renderAt(4.5);
        const hashSecond450 = readCanvasRgbaBase64();

        return { hashFirst450, hashAt1680, hashSecond450, dataUrl450 };
      }, styleId);

      const pngBytes = Buffer.from(hashes.dataUrl450.split(",")[1]!, "base64");
      const pngSha256 = createHash("sha256").update(pngBytes).digest("hex");
      writeFileSync(path.join(shotsDir, `${styleId}-4.50s.png`), pngBytes);

      expect(hashes.hashSecond450, `Out-of-order determinism failed on ${styleId}`).toBe(
        hashes.hashFirst450,
      );
      expect(hashes.hashAt1680, `Timeline motion did not change frame on ${styleId}`).not.toBe(
        hashes.hashFirst450,
      );
      styleHashesAt450.add(pngSha256);
    }

    // All 5 launch StylePacks must produce visually distinct frames
    expect(styleHashesAt450.size).toBe(5);

    // Hot style swap memory leak check (10 full swaps across styles -> flat geometry count -> 0 after dispose)
    const memReport = await page.evaluate(() => {
      const stage = (window as unknown as { __stage: any }).__stage;
      stage.setStyle("cinema-3d");
      const baseline = stage.getMemoryStats();

      const cycle = [
        "illustrated-2d",
        "ink-storybook",
        "pixel-diorama",
        "whitebox-lab",
        "cinema-3d",
      ];
      for (let round = 0; round < 2; round += 1) {
        for (const s of cycle) {
          stage.setStyle(s);
          stage.renderAt(2.2 + round * 0.5);
        }
      }
      const afterEightSwaps = stage.getMemoryStats();

      stage.dispose();
      const afterDispose = stage.getMemoryStats();

      return { baseline, afterEightSwaps, afterDispose };
    });

    expect(memReport.afterEightSwaps.geometries).toBe(memReport.baseline.geometries);
    expect(memReport.afterDispose.geometries).toBe(0);
  } finally {
    server.close();
  }
});
