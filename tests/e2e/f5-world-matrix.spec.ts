/**
 * F5 gate on the web path: one film that visits twelve worlds of the coverage matrix (the sea
 * floor, orbit, an insect's world, the ground cut open, a village in a blizzard, a storm over a
 * valley, fog, heat, a starry night, rain, golden-hour leaves, an overcast dawn). Every shot's
 * still is rendered on the static site; none is blank and no two look alike. The stills are
 * saved as one contact sheet for review.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<string, Record<string, unknown>>;
const outDir = path.join(repoRoot, "test-results", "f5-world-matrix");

const base = { setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "clear", mood: "wonder" };
const WORLDS: Array<{ id: string; line: string; world: Record<string, unknown> }> = [
  { id: "reef", line: "Under the sea, a reef is full of colour.", world: { ...base, place: "a coral reef", setting: "underwater" } },
  { id: "orbit", line: "High above, the planet turns in the dark.", world: { ...base, place: "high above the Earth", setting: "space", scale: "planet" } },
  { id: "tiny", line: "Down here, a blade of grass is a tower.", world: { ...base, place: "the grass under a garden bench", setting: "micro", scale: "macro" } },
  { id: "layers", line: "Cut the ground open and see its layers.", world: { ...base, place: "a farm field", cutaway: true, timeOfDay: "noon" } },
  { id: "village", line: "In the village, a blizzard buries the roofs.", world: { ...base, place: "a hillside village", scale: "village", weather: "blizzard" } },
  { id: "valley", line: "A storm rolls down the valley.", world: { ...base, place: "a green river land", scale: "valley", weather: "storm", mood: "tense" } },
  { id: "street", line: "Fog fills the empty street.", world: { ...base, place: "a town street", scale: "street", weather: "fog", timeOfDay: "dawn" } },
  { id: "desert", line: "On the desert road the air shimmers with heat.", world: { ...base, place: "a desert road", weather: "heat", timeOfDay: "noon" } },
  { id: "night", line: "At night the sky fills with stars.", world: { ...base, place: "a quiet hilltop", timeOfDay: "night" } },
  { id: "rain", line: "Then the rain comes.", world: { ...base, place: "an old orchard", weather: "rain" } },
  { id: "leaves", line: "The wind carries the last leaves.", world: { ...base, place: "a park lane", weather: "autumn_leaves", timeOfDay: "golden_hour" } },
  { id: "dawn", line: "And a grey morning begins again.", world: { ...base, place: "a quiet hilltop", weather: "overcast", timeOfDay: "dawn" } },
];

test("F5: twelve worlds of the matrix render on the web path", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(420_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    const kitchen = INTENTS["kitchen-day"]!;
    const intent = {
      schema: "mehan.film_intent/v3",
      title: "Twelve worlds",
      hook: kitchen.hook,
      logline: "A tour of twelve worlds.",
      lang: "en",
      genre: "factual",
      aspect: "16:9",
      duration: "full60s",
      locations: WORLDS.map((w) => ({ id: w.id, ...w.world })),
      cast: [{ id: "guide", name: "Guide", role: "host", look: "main" }],
      props: [],
      beats: WORLDS.map((w, i) => ({
        id: `b${String(i + 1).padStart(2, "0")}`,
        speaker: "narrator",
        narration: w.line,
        visual: w.line,
        function: i === 0 ? "establish" : "explain",
        focus: "place",
        location: w.id,
      })),
    };
    await page.getByTestId("itf-idea").fill("A tour of twelve worlds");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("Twelve worlds", { timeout: 120_000 });

    const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
    await expect(stills.first()).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 300_000 });
    const n = await stills.count();
    expect(n).toBeGreaterThanOrEqual(WORLDS.length);

    // Average colour and contrast of every still, and one contact sheet of them all.
    const stats = await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('[data-testid="pipeline-shot-stills-grid"] li img')];
      const w = 320;
      const h = 180;
      const cols = 4;
      const sheet = document.createElement("canvas");
      sheet.width = w * cols;
      sheet.height = h * Math.ceil(imgs.length / cols);
      const sctx = sheet.getContext("2d")!;
      const out: Array<{ mean: [number, number, number]; spread: number }> = [];
      for (let i = 0; i < imgs.length; i += 1) {
        const img = imgs[i]!;
        if (!img.complete) await new Promise((r) => img.addEventListener("load", r, { once: true }));
        const c = document.createElement("canvas");
        c.width = 64;
        c.height = 36;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0, 64, 36);
        const d = ctx.getImageData(0, 0, 64, 36).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let lo = 255;
        let hi = 0;
        for (let p = 0; p < d.length; p += 4) {
          r += d[p]!;
          g += d[p + 1]!;
          b += d[p + 2]!;
          const l = 0.3 * d[p]! + 0.59 * d[p + 1]! + 0.11 * d[p + 2]!;
          lo = Math.min(lo, l);
          hi = Math.max(hi, l);
        }
        const k = d.length / 4;
        out.push({ mean: [r / k, g / k, b / k], spread: hi - lo });
        sctx.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      }
      return { out, sheet: sheet.toDataURL("image/png") };
    });
    writeFileSync(path.join(outDir, "contact-sheet.png"), Buffer.from(stats.sheet.split(",")[1]!, "base64"));
    await info.attach("contact-sheet", { path: path.join(outDir, "contact-sheet.png"), contentType: "image/png" });

    for (const [i, s] of stats.out.entries()) expect(s.spread, `still ${i + 1} has detail`).toBeGreaterThan(40);
    // Twelve worlds, twelve looks: no two shots of different places share an average colour.
    const distinct = new Set(stats.out.map((s) => s.mean.map((v) => Math.round(v / 6)).join(",")));
    expect(distinct.size).toBeGreaterThanOrEqual(Math.min(n, WORLDS.length) - 1);
  } finally {
    await site.close();
  }
});
