/**
 * F3 gate: from an idea to a downloaded MP4 in at most six interactions on a fresh device, with the
 * recommended setup (MASTER-PLAN §4, §10). The Brand Kit (caption preset, text watermark) is set
 * first, outside the count, and the cover is saved so the overlay can be checked by eye.
 *
 * Counted: New film · type the idea · Copy prompt · paste the AI answer (builds at once) ·
 * Approve & lock · Export Final MP4.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<
  string,
  Record<string, unknown> & { title: string }
>;

let site: Awaited<ReturnType<typeof serveDistWeb>>;
test.beforeAll(async () => {
  site = await serveDistWeb();
});
test.afterAll(async () => {
  await site?.close();
});

test("F3: idea to MP4 in six interactions, Brand Kit on the film", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("mobile"), "Desktop run; the phone layout is covered by the Desk spec.");
  test.setTimeout(900_000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(site.url).origin });
  await page.goto(site.url);
  await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });

  // Brand Kit (setup, not counted): Comic captions and a text watermark bottom right.
  await page.getByTestId("settings-btn").click();
  await page.getByTestId("settings-tab-brand").click();
  await page.getByTestId("settings-caption-preset").click();
  await page.getByTestId("settings-caption-preset-opt-comic").click();
  await page.getByTestId("settings-wm-kind-text").click();
  await page.getByTestId("settings-wm-text").fill("@mehanstudio");
  await expect(page.getByTestId("settings-brand-preview")).toBeVisible();
  await page.getByTestId("tab-home").click();

  let interactions = 0;
  const act = async (fn: (p: Page) => Promise<void>) => {
    interactions += 1;
    await fn(page);
  };

  await act((p) => p.getByTestId("home-new-film").click());
  await act((p) => p.getByTestId("itf-idea").fill("Why does bread rise in a warm kitchen?"));
  await act((p) => p.getByTestId("itf-copy-prompt").click());
  // The Owner's AI answers; the answer is pasted into the Desk, which builds the film at once.
  const intent = { ...INTENTS["kitchen-day"]!, aspect: "9:16", duration: "test8s" };
  await page.evaluate((text) => navigator.clipboard.writeText(text), `Here you go:\n\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
  await act(async (p) => {
    await p.getByTestId("itf-reply").focus();
    await p.keyboard.press("Control+V");
  });
  await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });
  await act((p) => p.getByTestId("desk-approve-lock").click());
  const download = page.waitForEvent("download", { timeout: 840_000 });
  await act((p) => p.getByTestId("desk-export-mp4").click());
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.mp4$/);
  await expect(page.getByTestId("desk-result-ready")).toBeVisible({ timeout: 30_000 });
  expect(interactions).toBeLessThanOrEqual(6);

  // The cover carries the same overlay as the film.
  const cover = page.waitForEvent("download", { timeout: 120_000 });
  await page.getByTestId("desk-result-cover").click();
  const outDir = path.join(repoRoot, "test-results", "f3");
  mkdirSync(outDir, { recursive: true });
  const coverPath = path.join(outDir, "cover-comic-watermark.png");
  writeFileSync(coverPath, readFileSync(await (await cover).path()));
  await info.attach("cover", { path: coverPath, contentType: "image/png" });
});
