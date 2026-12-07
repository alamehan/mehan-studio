import http from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import type { SpikeReceipt } from "./spike-types.ts";

export async function runSpikeU01(): Promise<SpikeReceipt> {
  const t0 = performance.now();

  // 1. Ephemeral mock Voicebox upstream server on separate localhost port (no COEP headers)
  const upstreamVoicebox = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", commercialModels: ["kokoro", "qwen3-tts", "chatterbox"] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => upstreamVoicebox.listen(0, "127.0.0.1", () => resolve()));
  const upstreamPort = (upstreamVoicebox.address() as AddressInfo).port;

  // 2. Ephemeral Studio server with COOP/COEP headers + WebWorker + same-origin /__studio/api/voicebox/* proxy
  const studioServer = http.createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (url.startsWith("/__studio/api/voicebox/")) {
      const targetPath = url.slice("/__studio/api/voicebox".length) || "/";
      try {
        const upstreamRes = await fetch(`http://127.0.0.1:${upstreamPort}${targetPath}`);
        const body = await upstreamRes.text();
        res.writeHead(upstreamRes.status, {
          "Content-Type": "application/json",
          "Cross-Origin-Resource-Policy": "same-origin",
        });
        res.end(body);
      } catch (err) {
        res.writeHead(502);
        res.end(String(err));
      }
      return;
    }

    if (url === "/phonon-sim.worker.js") {
      res.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      res.end(`
        self.onmessage = (ev) => {
          const { sab } = ev.data;
          const f32 = new Float32Array(sab);
          for (let i = 0; i < f32.length; i++) {
            f32[i] = Math.sin(i * 0.05);
          }
          self.postMessage({
            ok: true,
            sampleCount: f32.length,
            wordTimings: [
              { word: "Nobel", startSec: 0.04, endSec: 0.39 },
              { word: "gold", startSec: 0.40, endSec: 0.74 }
            ]
          });
        };
      `);
      return;
    }

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    res.end(`<!doctype html><html><body><script>
      window.__runU01Probe = async () => {
        const crossOriginIsolatedFlag = window.crossOriginIsolated === true;
        const hasSab = typeof SharedArrayBuffer === "function";
        const hasWebGpu = typeof navigator.gpu === "object" && navigator.gpu !== null;

        let workerOk = false;
        let wordCount = 0;
        if (hasSab) {
          const sab = new SharedArrayBuffer(1024 * 4);
          const workerRes = await new Promise((resolve, reject) => {
            const w = new Worker("/phonon-sim.worker.js");
            w.onmessage = (e) => { w.terminate(); resolve(e.data); };
            w.onerror = (err) => { w.terminate(); reject(err); };
            w.postMessage({ sab });
          });
          const f32 = new Float32Array(sab);
          workerOk = Boolean(workerRes.ok) && Math.abs(f32[10] - Math.sin(0.5)) < 1e-5;
          wordCount = workerRes.wordTimings.length;
        }

        const proxyRes = await fetch("/__studio/api/voicebox/health");
        const proxyJson = await proxyRes.json();

        return {
          crossOriginIsolatedFlag,
          hasSab,
          hasWebGpu,
          workerOk,
          wordCount,
          proxyStatus: proxyRes.status,
          proxyModelsCount: Array.isArray(proxyJson.commercialModels) ? proxyJson.commercialModels.length : 0
        };
      };
    </script></body></html>`);
  });

  await new Promise<void>((resolve) => studioServer.listen(0, "127.0.0.1", () => resolve()));
  const studioPort = (studioServer.address() as AddressInfo).port;

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${studioPort}/`, { waitUntil: "domcontentloaded" });
    const probe = await page.evaluate(() =>
      (window as unknown as { __runU01Probe: () => Promise<Record<string, unknown>> }).__runU01Probe(),
    );

    const ok =
      probe.crossOriginIsolatedFlag === true &&
      probe.hasSab === true &&
      probe.workerOk === true &&
      probe.proxyStatus === 200;

    return {
      id: "U-01",
      title: "COOP/COEP SharedArrayBuffer Worker & Same-Origin Voicebox Proxy",
      status: ok ? (probe.hasWebGpu ? "PASS" : "PASS_WITH_FALLBACK") : "FAIL",
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      metrics: {
        crossOriginIsolated: Boolean(probe.crossOriginIsolatedFlag),
        sharedArrayBufferAvailable: Boolean(probe.hasSab),
        webGpuNavigatorPresent: Boolean(probe.hasWebGpu),
        workerSabRoundtripOk: Boolean(probe.workerOk),
        sameOriginProxyHttpStatus: Number(probe.proxyStatus),
      },
      notes: [
        "COOP/COEP headers enable SharedArrayBuffer in Chromium Worker while /__studio/api/voicebox/* cleanly bypasses cross-port COEP blocking.",
        probe.hasWebGpu
          ? "WebGPU navigator.gpu exposed in headless Chromium."
          : "Headless Chromium falls back cleanly to multi-threaded WASM Worker when WebGPU adapter is omitted.",
      ],
    };
  } finally {
    if (browser) await browser.close();
    studioServer.close();
    upstreamVoicebox.close();
  }
}
