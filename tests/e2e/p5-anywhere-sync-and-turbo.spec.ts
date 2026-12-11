/**
 * P5 gate: start a film on a phone, edit it on a laptop, render anywhere.
 *
 * Two independent browser contexts (a phone and a laptop: separate storage, as two devices) open
 * the static web app (`dist-web/`, as served by GitHub Pages) and sync one film through a private
 * GitHub repo (an in-memory Git Data API answering the browser's calls). Then the laptop pairs with
 * a local `mstudio node` (Turbo) and gets the film rendered on the PC.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStudioServer } from "@mehan-studio/studio";
import { type BrowserContext, devices, expect, type Page, test } from "@playwright/test";
import { fakeGithub } from "../../packages/studio/tests/support/fakeGithub.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const distWebDir = path.join(repoRoot, "dist-web");
// Placeholder credential for the in-memory fake only (never a real token).
const TOKEN = `github_pat_${"e2e0".repeat(10)}`;
const SHOWCASE = "alamehan-sand-locomotive";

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
};

async function serveDistWeb(): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!parsed.pathname.startsWith("/mehan-studio/")) {
      res.writeHead(404).end();
      return;
    }
    const rel = parsed.pathname.slice("/mehan-studio/".length) || "index.html";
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
  return { origin, close: () => new Promise<void>((r) => server.close(() => r())) };
}

/** Answers the browser's GitHub API calls from the shared in-memory repo. */
async function routeGithub(context: BrowserContext, gh: ReturnType<typeof fakeGithub>): Promise<void> {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type, accept, x-github-api-version",
    "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
  };
  await context.route("https://api.github.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const resp = await gh.fetchFn(req.url(), {
      method: req.method(),
      headers: await req.allHeaders(),
      ...(req.postData() ? { body: req.postData()! } : {}),
    });
    await route.fulfill({ status: resp.status, headers: { ...cors, "content-type": "application/json" }, body: await resp.text() });
  });
}

async function openAnywhere(page: Page): Promise<void> {
  await page.getByTestId("studio-info-btn").click();
  await expect(page.getByTestId("studio-info-dialog")).toBeVisible();
  const panel = page.getByTestId("anywhere-panel");
  if (!(await panel.isVisible())) await page.getByTestId("info-system-status-collapsible-trigger").click();
  await expect(panel).toBeVisible();
}

async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("studio-info-dialog")).toHaveCount(0);
}

async function connect(page: Page): Promise<void> {
  await page.getByTestId("sync-repo").fill("me/films");
  await page.getByTestId("sync-token").fill(TOKEN);
  await page.getByTestId("sync-connect").click();
  await expect(page.getByTestId("sync-connected")).toContainText("me/films");
  // The token is not kept in the form, the page or the address bar.
  await expect(page.getByTestId("sync-token")).toHaveCount(0);
  expect(await page.content()).not.toContain(TOKEN);
}

test("P5: start on a phone, edit on a laptop, render on the PC", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Runs once: it drives its own phone and laptop.");
  test.setTimeout(240_000);
  expect(existsSync(path.join(distWebDir, "index.html"))).toBe(true);

  const site = await serveDistWeb();
  const gh = fakeGithub({ token: TOKEN });
  const phone = await browser.newContext({ ...devices["Pixel 7"], viewport: { width: 375, height: 812 } });
  const laptop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const turboWs = mkdtempSync(path.join(os.tmpdir(), "mstudio-turbo-e2e-"));
  let node: Awaited<ReturnType<typeof startStudioServer>> | null = null;
  try {
    await routeGithub(phone, gh);
    await routeGithub(laptop, gh);

    // 1. Phone: open the web app, connect the private repo, send the film.
    const p = await phone.newPage();
    await p.goto(`${site.origin}/mehan-studio/`);
    await expect(p.getByTestId("studio-info-btn")).toBeVisible({ timeout: 30_000 });
    await openAnywhere(p);
    await connect(p);
    await p.getByTestId("sync-push").click();
    await expect(p.getByTestId(`sync-pull-${SHOWCASE}`)).toBeVisible();
    expect(gh.files().some((f) => f.path === `mehan-projects/${SHOWCASE}.mehan`)).toBe(true);
    await closeDialog(p);

    // 2. Laptop: connect, open the phone's film (a copy beside its own showcase film), edit, send back.
    const l = await laptop.newPage();
    await l.goto(`${site.origin}/mehan-studio/`);
    await expect(l.getByTestId("studio-info-btn")).toBeVisible({ timeout: 30_000 });
    await openAnywhere(l);
    await connect(l);
    await l.getByTestId(`sync-pull-${SHOWCASE}`).click();
    await expect(l.getByTestId(`sync-pull-${SHOWCASE}`)).toBeVisible();
    await closeDialog(l);
    await l.getByTestId("tab-studio").click();
    await l.getByTestId("inspector-tab-stage").click();
    await l.getByTestId("studio-style-select").click();
    await l.getByTestId("studio-style-select-opt-ink-storybook").click();
    await openAnywhere(l);
    const before = gh.calls.filter((c) => c.startsWith("PATCH")).length;
    await l.getByTestId("sync-push").click();
    await expect.poll(() => gh.calls.filter((c) => c.startsWith("PATCH")).length).toBe(before + 1);
    await expect(l.getByTestId("sync-conflict")).toHaveCount(0);
    await closeDialog(l);

    // 3. Phone: the repo has the laptop's edit; the phone's film updates in place (no copy).
    await openAnywhere(p);
    await p.getByTestId("sync-refresh").click();
    await expect(p.getByTestId("sync-remote-list")).toContainText(/newer in repo|lebih baru di repo/, { timeout: 15_000 });
    await p.getByTestId(`sync-pull-${SHOWCASE}`).click();
    await expect(p.getByTestId("sync-remote-list")).toContainText(/synced|tersinkron/, { timeout: 15_000 });
    await closeDialog(p);
    await p.getByTestId("tab-studio").click();
    await p.getByTestId("inspector-tab-stage").click();
    await expect(p.getByTestId("studio-style-select")).toContainText(/ink/i);

    // 4. Laptop + PC: pair with `mstudio node` (Turbo) and render the film there.
    let renderedSlug = "";
    node = await startStudioServer({
      workspaceDir: turboWs,
      port: 0,
      turbo: {
        allowedOrigins: [site.origin],
        renderEpisode: async (ws, slug, o) => {
          renderedSlug = slug;
          for (let f = 0; f <= 10; f += 1) o.onProgress(f, 10);
          const out = path.join(ws, "episodes", slug, "short.mp4");
          writeFileSync(out, Buffer.alloc(4096, 7));
          return { mp4Path: out };
        },
      },
    });
    await l.goto(`${site.origin}/mehan-studio/#turbo=${encodeURIComponent(node.url)}&key=${node.pairingKey}`);
    await expect(l.getByTestId("studio-info-btn")).toBeVisible({ timeout: 30_000 });
    // The pairing key leaves the address bar as soon as the app starts.
    expect(l.url()).not.toContain("key=");
    await openAnywhere(l);
    await expect(l.getByTestId("turbo-status")).toContainText(/Paired|Terhubung/);
    const download = l.waitForEvent("download");
    await l.getByTestId("turbo-render").click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.mp4$/);
    const saved = path.join(turboWs, "downloaded.mp4");
    await file.saveAs(saved);
    expect(statSync(saved).size).toBe(4096);
    expect(renderedSlug).toMatch(new RegExp(`^${SHOWCASE}`));
    expect(existsSync(path.join(turboWs, "episodes", renderedSlug, "scene.json"))).toBe(true);
  } finally {
    await node?.close();
    await phone.close();
    await laptop.close();
    await site.close();
    rmSync(turboWs, { recursive: true, force: true });
  }
});
