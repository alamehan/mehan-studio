import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const previewsDir = path.join(repoRoot, "packages", "styles", "previews");

async function main(): Promise<void> {
  mkdirSync(previewsDir, { recursive: true });

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import * as Engine from "@mehan-studio/engine";
        import * as Pipeline from "@mehan-studio/pipeline/browser";
        import * as Styles from "@mehan-studio/styles";
        window.__PREVIEW = { Engine, Pipeline, Styles };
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
    res.end(`<!doctype html><html><body style="margin:0;background:#0b0f19;">
      <canvas id="stage" width="800" height="500"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    const rendered = await page.evaluate(() => {
      const { Engine, Pipeline } = (window as unknown as { __PREVIEW: Record<string, any> })
        .__PREVIEW;
      const canvas = document.getElementById("stage") as HTMLCanvasElement;
      const stage = new Engine.StageRuntime({ canvas, quality: "ultra" });
      const templates = Pipeline.buildFlagshipShowcaseTemplates({
        includeRecordedWavPaths: false,
      });

      const out: Array<{ styleId: string; dataUrl: string }> = [];
      for (const tpl of templates) {
        const scene16x9 = {
          ...tpl.scene,
          canvasFormat: "16:9" as const,
          introTransition: "none" as const,
        };
        const beatAudios = new Map<string, any>();
        for (let i = 0; i < scene16x9.beats.length; i += 1) {
          const b = scene16x9.beats[i]!;
          beatAudios.set(
            b.id,
            Pipeline.synthesizeDeterministicDraftSpeech({
              rawScript: b.rawScript,
              voicePitchHz: 140,
              sampleRate: 24000,
            }),
          );
        }
        const wordMap = Pipeline.alignEpisodeBeats({ scene: scene16x9, beatAudios }).wordMap;
        stage.loadEpisode({ scene: scene16x9, wordMap });
        stage.resize(800, 500);
        stage.renderAt(1.8);
        out.push({
          styleId: scene16x9.styleId,
          dataUrl: canvas.toDataURL("image/webp", 0.9),
        });
      }
      stage.dispose();
      return out;
    });

    for (const item of rendered) {
      const b64 = item.dataUrl.split(",")[1];
      if (!b64) continue;
      const bytes = Buffer.from(b64, "base64");
      const target = path.join(previewsDir, `${item.styleId}.webp`);
      writeFileSync(target, bytes);
      console.log(`[build-style-previews] Wrote ${item.styleId}.webp (${(bytes.byteLength / 1024).toFixed(1)} KB)`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
