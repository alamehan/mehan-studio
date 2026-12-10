import { existsSync, statSync } from "node:fs";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FilmQaThresholds, FilmQualityReport } from "@mehan-studio/pipeline/film-qa";
import { launchBestWebCodecsBrowser } from "../render/WebCodecsRunner.js";

/**
 * Pixel film QA gate for real MP4 files: decodes every frame in a WebCodecs-capable browser
 * (Chrome/Edge; H.264 needs the proprietary decoder) and scores sharpness, cut flicker,
 * occlusion, camera jitter, exposure and static shots with `@mehan-studio/pipeline/film-qa`.
 */
export interface FilmQaFileResult {
  file: string;
  source: { width: number; height: number; fps: number };
  report: FilmQualityReport;
  analyzeSec: number;
}

const hereDir = path.dirname(fileURLToPath(import.meta.url));
const cliPkgRoot = existsSync(path.join(hereDir, "..", "..", "package.json"))
  ? path.resolve(hereDir, "..", "..")
  : path.resolve(hereDir, "..");

async function buildAnalyzerBundle(): Promise<string> {
  const esbuild = await import("esbuild");
  const bundle = await esbuild.build({
    stdin: {
      contents: `import * as MB from "mediabunny"; import * as FQ from "@mehan-studio/pipeline/film-qa"; window.MB = MB; window.FQ = FQ;`,
      resolveDir: cliPkgRoot,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
  });
  return bundle.outputFiles[0]!.text;
}

export async function analyzeFilmQualityFiles(
  mp4Paths: readonly string[],
  options: { thresholds?: Partial<FilmQaThresholds>; onResult?: (r: FilmQaFileResult) => void } = {},
): Promise<FilmQaFileResult[]> {
  for (const p of mp4Paths) {
    if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`MP4 not found: ${p}`);
  }
  const js = await buildAnalyzerBundle();
  const server = http.createServer((req, res) => {
    if (req.url === "/fq.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(js);
      return;
    }
    const m = /^\/v(\d+)\.mp4$/.exec(req.url ?? "");
    const file = m ? mp4Paths[Number(m[1])] : undefined;
    if (file) {
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": statSync(file).size });
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body><script src="/fq.js"></script></body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const { browser } = await launchBestWebCodecsBrowser();
  const results: FilmQaFileResult[] = [];
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    for (let i = 0; i < mp4Paths.length; i += 1) {
      const t0 = Date.now();
      const out = await page.evaluate(
        async ({ src, thresholds }) => {
          type W = Window & { MB: any; FQ: any };
          const { MB, FQ } = window as unknown as W;
          const buf = await (await fetch(src)).arrayBuffer();
          const input = new MB.Input({ source: new MB.BufferSource(buf), formats: [MB.MP4] });
          const track = (await input.getVideoTracks())[0];
          if (!track) throw new Error("No video track.");
          if (!(await track.canDecode())) throw new Error(`This browser cannot decode codec ${track.codec}.`);
          const stats = await track.computePacketStats(240);
          const fps = Math.max(1, Math.round(stats.averagePacketRate));
          const size = FQ.filmQaAnalysisSize(track.displayWidth, track.displayHeight);
          const sink = new MB.CanvasSink(track, { width: size.width, height: size.height, fit: "fill" });
          const analyzer = new FQ.FilmFrameAnalyzer({ width: size.width, height: size.height, fps });
          const canvas = document.createElement("canvas");
          canvas.width = size.width;
          canvas.height = size.height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          for await (const wrapped of sink.canvases()) {
            ctx.drawImage(wrapped.canvas, 0, 0);
            analyzer.push(ctx.getImageData(0, 0, size.width, size.height).data, wrapped.timestamp);
          }
          input.dispose();
          return {
            source: { width: track.displayWidth, height: track.displayHeight, fps },
            report: analyzer.finish({ ...FQ.DEFAULT_FILM_QA_THRESHOLDS, ...thresholds }),
          };
        },
        { src: `/v${i}.mp4`, thresholds: options.thresholds ?? {} },
      );
      const result: FilmQaFileResult = {
        file: mp4Paths[i]!,
        source: out.source,
        report: out.report as FilmQualityReport,
        analyzeSec: (Date.now() - t0) / 1000,
      };
      results.push(result);
      options.onResult?.(result);
    }
  } finally {
    await browser.close();
    server.close();
  }
  return results;
}
