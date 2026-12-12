/**
 * Asset layer "sculta" on the static site: an intent whose AI sculpted two unusual objects (a
 * piggy bank and an abacus) builds with those models compiled in this browser by the Sculta WASM
 * engine (fetched only for this film), framed on them, with no stand-in. A script that does not
 * compile is reported on the Desk. Stills are saved for review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { FOUNDRY_EXAMPLE } from "../../packages/pipeline/src/pipeline/PipelineStageKit.js";
import { SCULTA_EXAMPLE } from "../../packages/pipeline/src/intent/ScultaGuide.js";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const outDir = path.join(repoRoot, "test-results", "f7-sculta");
const W = { setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" };

const PIGGY = `body = sphere(0.10) | scale(1.25, 0.95, 0.9) | move(0, 0, 0.11) | mat("pink", color=(0.95, 0.6, 0.7))
snout = cyl(0.035, 0.04, axis=x, at=(0.125, 0, 0.12)) | mat("snout", color=(0.9, 0.5, 0.6))
legs = cyl(0.022, 0.05, at=[(0.06,0.05,0.025),(0.06,-0.05,0.025),(-0.06,0.05,0.025),(-0.06,-0.05,0.025)]) | mat("leg", color=(0.92, 0.55, 0.65))
ears = cone(0.03, 0, 0.04, at=[(0.07,0.04,0.2),(0.07,-0.04,0.2)]) | mat("ear", color=(0.92, 0.55, 0.65))
slot = box(0.05, 0.008, 0.02, at=(0, 0, 0.205)) | mat("slot", color=(0.15, 0.1, 0.1))`;
const ABACUS = `frame = box(0.34, 0.04, 0.02, at=[(0,0,0.01),(0,0,0.25)]) | mat("wood", color=(0.55, 0.33, 0.18))
posts = box(0.02, 0.04, 0.26, at=[(-0.16,0,0.13),(0.16,0,0.13)]) | mat("wood2", color=(0.5, 0.3, 0.16))
rods = cyl(0.003, 0.3, axis=x, at=[(0,0,0.05),(0,0,0.09),(0,0,0.13),(0,0,0.17),(0,0,0.21)]) | mat("rod", color=(0.8, 0.8, 0.78), metallic=0.8)
beads = sphere(0.014) | add(sphere(0.014), at=[(0.03,0,0),(0.06,0,0),(-0.13,0,0.04),(-0.1,0,0.04),(0.02,0,0.08),(0.05,0,0.08),(-0.07,0,0.12),(0.07,0,0.16)]) | move(-0.05, 0, 0.05) | mat("bead", color=(0.85, 0.2, 0.15))`;

const intent = (withBroken: boolean) => ({
  schema: "mehan.film_intent/v3",
  title: withBroken ? "Counting coins, broken gizmo" : "Counting coins",
  hook: "Saving starts small.",
  logline: "A piggy bank and an abacus teach a child to count savings.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "test8s",
  locations: [{ id: "desk", ...W, place: "a child's study desk" }],
  cast: [],
  props: [
    { id: "piggy", name: "Piggy bank", importance: "hero", sculpt: PIGGY },
    { id: "abacus", name: "Abacus", importance: "support", sculpt: ABACUS },
    ...(withBroken ? [{ id: "gizmo", name: "Wobble gizmo", importance: "support", sculpt: "body = sphere(0.1) | frobnicate(3)" }] : []),
  ],
  beats: [
    { id: "b01", narration: "Every coin goes into the piggy bank.", speaker: "narrator", visual: "A pink piggy bank on the desk", function: "establish", focus: "piggy", location: "desk" },
    { id: "b02", narration: "The abacus counts what we saved.", speaker: "narrator", visual: "Red beads slide on the abacus", function: "explain", focus: "abacus", location: "desk" },
  ],
});

test("F7: the AI's own models are compiled by Sculta WASM in the browser", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(360_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  const wasmRequests: string[] = [];
  page.on("request", (r) => {
    if (/sculta.*\.wasm/.test(r.url())) wasmRequests.push(r.url());
  });
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    // The engine is not part of the first load.
    expect(wasmRequests).toEqual([]);

    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("Counting coins");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent(false))}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("Counting coins", { timeout: 120_000 });
    expect(wasmRequests.length).toBeGreaterThan(0);
    await expect(page.getByTestId("desk-pre-standins")).toHaveText(/Every object has a real model|Semua objek sudah punya model asli/);

    const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
    await expect(stills.first()).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 240_000 });
    const srcs = await stills.evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
    srcs.forEach((src, i) => {
      const b64 = src.split(",")[1] ?? "";
      if (b64) writeFileSync(path.join(outDir, `shot-${String(i + 1).padStart(2, "0")}.jpg`), Buffer.from(b64, "base64"));
    });

    // The sculpted models are on the stage (registered under their Sculta keys).
    const reg = await page.evaluate(() => (window as unknown as { __mehanRegisteredGlbIds?: () => string[] }).__mehanRegisteredGlbIds?.() ?? null);
    if (reg) expect(reg.filter((id) => id.startsWith("sculta--")).length).toBeGreaterThanOrEqual(2);

    // A script that does not compile is never silent: the Desk names it.
    await page.getByTestId("tab-home").click();
    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("Broken gizmo");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent(true))}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("broken gizmo", { timeout: 120_000 });
    await expect(page.getByTestId("desk-pre-standins")).toContainText("Wobble gizmo");

    // Stage files, Stage 3, on the static web: a pasted Sculta model and a Foundry JSON asset
    // both build on this device (no "run pnpm dev", no CLI).
    const trigger = page.getByTestId("desk-advanced-trigger");
    if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
    await page.getByTestId("pipeline-stage-card-assets").click();
    for (const reply of [
      `\`\`\`sculta\n${SCULTA_EXAMPLE}\n\`\`\``,
      `\`\`\`json\n${JSON.stringify(FOUNDRY_EXAMPLE)}\n\`\`\``,
    ]) {
      await page.getByTestId("pipeline-paste-textarea").fill(reply);
      await page.getByTestId("pipeline-import-reply-btn").click();
      await expect(page.getByTestId("pipeline-import-success")).toBeVisible({ timeout: 60_000 });
    }
  } finally {
    await site.close();
  }
});
