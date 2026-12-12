/**
 * Serves `dist-web/` (the static app as GitHub Pages hosts it) under `/mehan-studio/` on a free
 * local port. Run `pnpm build:web` first.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const distWebDir = path.join(repoRoot, "dist-web");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".webmanifest": "application/manifest+json",
};

export async function serveDistWeb(): Promise<{ origin: string; url: string; close: () => Promise<void> }> {
  if (!existsSync(path.join(distWebDir, "index.html"))) throw new Error("dist-web/ is missing: run `pnpm build:web` first.");
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!parsed.pathname.startsWith("/mehan-studio/")) {
      res.writeHead(404).end();
      return;
    }
    const rel = decodeURIComponent(parsed.pathname.slice("/mehan-studio/".length)) || "index.html";
    const filePath = path.resolve(distWebDir, rel);
    if (!filePath.startsWith(distWebDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream" });
    res.end(readFileSync(filePath));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // Close idle and open keep-alive connections too (a page's workers may still hold one), so
  // closing never waits for the browser.
  return {
    origin,
    url: `${origin}/mehan-studio/`,
    close: () =>
      new Promise<void>((r) => {
        server.close(() => r());
        server.closeAllConnections();
      }),
  };
}
