import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { alignEpisodeBeats, buildFilm, synthesizeDeterministicDraftSpeech } from "@mehan-studio/pipeline";
import { resolveEffectiveSceneActs, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { expect, test } from "@playwright/test";
import * as esbuild from "esbuild";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A compiled 4-location film: bedroom, city street, forest park and a sunset coast. */
const FOUR_PLACES = {
  schema: "mehan.film_intent/v3",
  title: "A day with two friends",
  hook: "Two friends, one day, four places.",
  logline: "From a cozy bedroom through the city and a park to the sea at sunset.",
  aspect: "16:9",
  duration: "standard",
  locations: [
    { id: "bedroom", place: "a cozy morning bedroom", setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" },
    { id: "street", place: "a city street with a bus stop and street lamps", setting: "outdoor", scale: "street", timeOfDay: "noon", weather: "clear", mood: "warm" },
    { id: "park", place: "a quiet forest park with a pond", setting: "outdoor", scale: "landscape", timeOfDay: "afternoon", weather: "clear", mood: "calm" },
    { id: "coast", place: "a sunset coast with a lighthouse", setting: "outdoor", scale: "landscape", timeOfDay: "golden_hour", weather: "clear", mood: "calm" },
  ],
  cast: [
    { id: "raka", name: "Raka", look: "main" },
    { id: "friend", name: "Friend", look: "alamehan_npc" },
  ],
  props: [
    { id: "chair", name: "chair", importance: "support" },
    { id: "bicycle", name: "vintage bicycle", importance: "hero" },
    { id: "guitar", name: "acoustic guitar", importance: "support" },
    { id: "sailboat", name: "wooden sailboat", importance: "support" },
  ],
  beats: [
    { id: "b01", narration: "In the cozy morning bedroom, two friends wake beside a chair.", visual: "Two friends wake up.", location: "bedroom", function: "establish", focus: "chair" },
    { id: "b02", narration: "Out on the city street, they walk past a vintage bicycle.", visual: "The friends walk past a bicycle.", location: "street", function: "action", focus: "bicycle" },
    { id: "b03", narration: "In the quiet forest park, Raka plays an acoustic guitar beside a pond.", visual: "Raka plays the guitar.", location: "park", function: "explain", focus: "guitar" },
    { id: "b04", narration: "At golden sunset by the sea, a lighthouse guides a wooden sailboat home.", visual: "A sailboat on the sunset sea.", location: "coast", function: "outro", focus: "sailboat" },
  ],
};

test("Wave A Gate: compiled 4-location film, out-of-order pixel determinism & visual QA", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop WebGL harness runs once");

  const built = buildFilm({ slug: "wave-a-multiscene-proof", intent: FOUR_PLACES });
  if (!built.ok) throw new Error("The 4-location film did not compile.");
  const scene = SceneDocumentV1Schema.parse(built.film.scene);
  const beatAudios = new Map(
    scene.beats.map((b) => [
      b.id,
      synthesizeDeterministicDraftSpeech({ rawScript: b.rawScript }),
    ]),
  );
  const { wordMap } = alignEpisodeBeats({ scene, beatAudios });
  const acts = resolveEffectiveSceneActs(scene, wordMap);

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import * as Engine from "@mehan-studio/engine";
        import * as Schema from "@mehan-studio/schema";
        import * as Styles from "@mehan-studio/styles";
        window.__MS = { Engine, Schema, Styles };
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
      <canvas id="stage" width="960" height="540" style="width:960px;height:540px;"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  try {
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    const sampleTimes = acts.map((a) =>
      Number((a.startSec + Math.min(1.1, (a.endSec - a.startSec) * 0.45)).toFixed(2)),
    );

    const probe = await page.evaluate(
      (arg) => {
        const { Engine } = (window as unknown as { __MS: Record<string, any> }).__MS;
        const canvas = document.getElementById("stage") as HTMLCanvasElement;
        const stage = new Engine.StageRuntime({ canvas, quality: "ultra" });

        stage.loadEpisode({ scene: arg.scene, wordMap: arg.wordMap });
        stage.resize(960, 540);

        const digestCanvas = (): string => {
          const gl = stage.renderer.getContext() as WebGL2RenderingContext;
          const w = stage.canvas.width;
          const h = stage.canvas.height;
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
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

        const firstPassHashes: string[] = [];
        const pngShots: Array<{ actId: string; builder: string; dataUrl: string }> = [];
        for (let i = 0; i < arg.sampleTimes.length; i += 1) {
          stage.renderAt(arg.sampleTimes[i]!);
          firstPassHashes.push(digestCanvas());
          pngShots.push({
            actId: arg.actMeta[i]!.id,
            builder: arg.actMeta[i]!.builder,
            dataUrl: stage.canvas.toDataURL("image/png"),
          });
        }

        // Out-of-order reverse seeks across all 4 scenes (`s04 -> s02 -> s01 -> s03`)
        const reverseOrder = [3, 1, 0, 2].filter((idx) => idx < arg.sampleTimes.length);
        const secondPassMap: Record<number, string> = {};
        for (const idx of reverseOrder) {
          stage.renderAt(arg.sampleTimes[idx]!);
          secondPassMap[idx] = digestCanvas();
        }

        // Also capture Illustrated-2D & Ink-Storybook variants on Scene 3 (the park)
        const seatedTime = arg.sampleTimes[2] ?? arg.sampleTimes[0]!;
        stage.setStyle("illustrated-2d");
        stage.renderAt(seatedTime);
        const illustShot = stage.canvas.toDataURL("image/png");

        stage.setStyle("ink-storybook");
        stage.renderAt(seatedTime);
        const storybookShot = stage.canvas.toDataURL("image/png");

        stage.dispose();
        const afterDispose = stage.getMemoryStats();

        return {
          actCount: arg.sampleTimes.length,
          firstPassHashes,
          secondPassMap,
          pngShots,
          illustShot,
          storybookShot,
          afterDispose,
        };
      },
      {
        scene,
        wordMap,
        sampleTimes,
        actMeta: acts.map((a) => ({ id: a.id, builder: a.environment.builder })),
      },
    );

    expect(probe.actCount).toBe(4);
    expect(new Set(probe.firstPassHashes).size).toBe(4);

    for (const [idxStr, secondHash] of Object.entries(probe.secondPassMap)) {
      const idx = Number(idxStr);
      expect(secondHash, `Out-of-order multi-scene seek mismatch on scene index ${idx}`).toBe(
        probe.firstPassHashes[idx],
      );
    }
    expect(probe.afterDispose.geometries).toBe(0);

    const outDir = path.join(repoRoot, ".ops", "wave-a-shots");
    mkdirSync(outDir, { recursive: true });
    for (const shot of probe.pngShots) {
      const bytes = Buffer.from(shot.dataUrl.split(",")[1]!, "base64");
      writeFileSync(path.join(outDir, `${shot.actId}-${shot.builder}.png`), bytes);
    }
    writeFileSync(
      path.join(outDir, "s03-illustrated-2d.png"),
      Buffer.from(probe.illustShot.split(",")[1]!, "base64"),
    );
    writeFileSync(
      path.join(outDir, "s03-ink-storybook.png"),
      Buffer.from(probe.storybookShot.split(",")[1]!, "base64"),
    );
  } finally {
    server.close();
  }
});
