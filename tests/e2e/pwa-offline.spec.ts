/**
 * The static site is an installable app that opens offline: the manifest is valid, the service
 * worker precaches the whole app shell, and a reload with no network still reaches the Desk.
 * Run `pnpm build:web` first.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { distWebDir, serveDistWeb } from "./support/staticSite.js";

let site: Awaited<ReturnType<typeof serveDistWeb>>;
test.beforeAll(async () => {
  site = await serveDistWeb();
});
test.afterAll(async () => {
  await site?.close();
});

test("installable and opens offline", async ({ page, context }) => {
  test.setTimeout(240_000);
  const swSource = readFileSync(path.join(distWebDir, "sw.js"), "utf8");
  const shellCount = (JSON.parse(swSource.match(/const SHELL = (\[.*\]);/)![1]!) as string[]).length;

  await page.goto(`${site.url}?pwa`);
  await expect(page.getByTestId("directors-desk")).toBeVisible({ timeout: 60_000 });

  // Manifest: name, standalone display, icons that load.
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    const json = (await (await fetch(href)).json()) as { name: string; display: string; start_url: string; icons: Array<{ src: string; purpose: string }> };
    const icons = await Promise.all(json.icons.map(async (i) => (await fetch(new URL(i.src, href))).ok));
    return { ...json, iconsOk: icons.every(Boolean) };
  });
  expect(manifest.name).toBe("Mehan Studio");
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i) => i.purpose).sort()).toEqual(["any", "maskable"]);
  expect(manifest.iconsOk).toBe(true);

  // The worker installs, controls the page and holds every shell file.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 120_000 });
  const cached = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith("ms-shell-"));
    return key ? (await (await caches.open(key)).keys()).length : 0;
  });
  expect(cached).toBe(shellCount);

  // Offline: a reload still opens the app.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("directors-desk")).toBeVisible({ timeout: 60_000 });
  await context.setOffline(false);
});
