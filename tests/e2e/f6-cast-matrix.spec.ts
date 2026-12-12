/**
 * F6 gate on the web path: one film through every cast cell of the coverage matrix in ten
 * locations: nobody, one character, a dressed group (a king, a chef, a guard), two hundred
 * marching soldiers, a herd of mammoths, a school of fish, ants and bees in an insect's world, a
 * talking clock with a face, a farmyard of animals and a vase that shatters. Every shot's still is
 * rendered on the static site (none blank, saved as a contact sheet), and playback of the
 * two-hundred crowd holds the desktop budget (≥ 30 fps).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const outDir = path.join(repoRoot, "test-results", "f6-cast-matrix");
const W = { setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "clear", mood: "wonder" };

const intent = {
  schema: "mehan.film_intent/v3",
  title: "Everyone on stage",
  hook: "Who lives here?",
  logline: "A tour of every kind of cast.",
  lang: "en",
  genre: "fiction",
  aspect: "16:9",
  duration: "full60s",
  locations: [
    { id: "meadow", ...W, place: "an empty autumn meadow", timeOfDay: "golden_hour", weather: "autumn_leaves" },
    { id: "bakery", ...W, place: "a small bakery kitchen", setting: "indoor", scale: "room" },
    { id: "court", ...W, place: "a castle courtyard", scale: "street" },
    { id: "road", ...W, place: "a dusty road to a Roman fort", timeOfDay: "noon" },
    { id: "tundra", ...W, place: "a frozen tundra", weather: "snow" },
    { id: "reef", ...W, place: "a coral reef", setting: "underwater" },
    { id: "garden", ...W, place: "under a rose bush", setting: "micro", scale: "macro" },
    { id: "shop", ...W, place: "a clockmaker's shop", setting: "indoor", scale: "room", timeOfDay: "evening" },
    { id: "farm", ...W, place: "a farmyard", scale: "village" },
    { id: "parlour", ...W, place: "a cosy parlour", setting: "indoor", scale: "room", timeOfDay: "afternoon" },
  ],
  cast: [
    { id: "baker", name: "Mira", role: "baker", look: "main" },
    { id: "king", name: "Arthur", role: "the old king", look: "alamehan" },
    { id: "chef", name: "Rosa", role: "palace chef", look: "alamehan_npc" },
    { id: "guard", name: "Bram", role: "royal guard soldier", look: "alamehan_npc" },
    { id: "tock", name: "Tock", role: "a grumpy old clock", prop: "clock" },
  ],
  props: [
    { id: "leaf-pile", name: "a pile of autumn leaves", importance: "hero" },
    { id: "clock", name: "a tall grandfather clock", importance: "hero" },
    { id: "vase", name: "a blue flower vase", importance: "hero" },
  ],
  crowds: [
    { id: "legion", what: "Roman soldiers marching", count: 200, location: "road" },
    { id: "herd", what: "a herd of woolly mammoths", count: 9, location: "tundra" },
    { id: "school", what: "a school of clownfish", count: 60, location: "reef" },
    { id: "ants", what: "ants marching in a line", count: 30, location: "garden" },
    { id: "bees", what: "bees", count: 25, location: "garden" },
    { id: "farm", what: "chickens", count: 14, location: "farm" },
    { id: "cows", what: "cows", count: 6, location: "farm" },
  ],
  beats: [
    { id: "b01", narration: "Nobody is here, only the leaves.", speaker: "narrator", visual: "Leaves drift over an empty meadow", function: "establish", focus: "leaf-pile", location: "meadow" },
    { id: "b02", narration: "One baker starts her day.", speaker: "narrator", visual: "Mira kneads dough", function: "introduce", focus: "baker", location: "bakery" },
    { id: "b03", narration: "The king, his chef and his guard meet.", speaker: "narrator", visual: "Three figures talk in the courtyard", function: "explain", focus: "king", location: "court" },
    { id: "b04", narration: "Two hundred soldiers march to the fort.", speaker: "narrator", visual: "A legion marches past", function: "action", focus: "place", location: "road" },
    { id: "b05", narration: "Mammoths cross the frozen plain.", speaker: "narrator", visual: "A herd walks through the snow", function: "explain", focus: "place", location: "tundra" },
    { id: "b06", narration: "Under the sea, fish move as one.", speaker: "narrator", visual: "A school of fish circles the reef", function: "explain", focus: "place", location: "reef" },
    { id: "b07", narration: "Down here, ants march and bees buzz.", speaker: "narrator", visual: "Ants walk in a line under buzzing bees", function: "explain", focus: "place", location: "garden" },
    { id: "b08", narration: "Who wound me so tight?", speaker: "actor:tock", visual: "The old clock blinks and talks", function: "react", focus: "clock", location: "shop" },
    { id: "b09", narration: "On the farm, everyone is busy.", speaker: "narrator", visual: "Chickens peck and cows graze", function: "explain", focus: "place", location: "farm" },
    { id: "b10", narration: "And then the vase breaks.", speaker: "narrator", visual: "The blue vase shatters", function: "climax", focus: "vase", location: "parlour", event: "shatter" },
  ],
};

test("F6: every cast cell renders on the web path; two hundred figures hold 30 fps", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(480_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  try {
    await page.goto(`${site.url}${site.url.includes("?") ? "&" : "?"}perf=1`);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("Everyone on stage");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("Everyone on stage", { timeout: 120_000 });

    const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
    await expect(stills.first()).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 300_000 });
    const n = await stills.count();
    expect(n).toBeGreaterThanOrEqual(intent.beats.length);

    const stats = await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('[data-testid="pipeline-shot-stills-grid"] li img')];
      const w = 320;
      const h = 180;
      const cols = 4;
      const sheet = document.createElement("canvas");
      sheet.width = w * cols;
      sheet.height = h * Math.ceil(imgs.length / cols);
      const sctx = sheet.getContext("2d")!;
      const out: Array<{ spread: number; png: string }> = [];
      for (let i = 0; i < imgs.length; i += 1) {
        const img = imgs[i]!;
        if (!img.complete) await new Promise((r) => img.addEventListener("load", r, { once: true }));
        const c = document.createElement("canvas");
        c.width = 64;
        c.height = 36;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0, 64, 36);
        const d = ctx.getImageData(0, 0, 64, 36).data;
        let lo = 255;
        let hi = 0;
        for (let p = 0; p < d.length; p += 4) {
          const l = 0.3 * d[p]! + 0.59 * d[p + 1]! + 0.11 * d[p + 2]!;
          lo = Math.min(lo, l);
          hi = Math.max(hi, l);
        }
        const full = document.createElement("canvas");
        full.width = img.naturalWidth;
        full.height = img.naturalHeight;
        full.getContext("2d")!.drawImage(img, 0, 0);
        out.push({ spread: hi - lo, png: full.toDataURL("image/png") });
        sctx.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      }
      return { out, sheet: sheet.toDataURL("image/png") };
    });
    writeFileSync(path.join(outDir, "contact-sheet.png"), Buffer.from(stats.sheet.split(",")[1]!, "base64"));
    await info.attach("contact-sheet", { path: path.join(outDir, "contact-sheet.png"), contentType: "image/png" });
    for (const [i, s] of stats.out.entries()) {
      writeFileSync(path.join(outDir, `still-${String(i + 1).padStart(2, "0")}.png`), Buffer.from(s.png.split(",")[1]!, "base64"));
      expect(s.spread, `still ${i + 1} has detail`).toBeGreaterThan(40);
    }

    // Playback of the act with two hundred soldiers: real frames (rAF), each one a full renderAt.
    await page.getByTestId("tab-studio").click();
    await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    const perf = await page.evaluate(
      () =>
        new Promise<{ fps: number; figures: number; p95: number }>((resolve) => {
          type Rt = {
            renderAt(t: number): void;
            activeLoad: { wordMap: { beats: Array<{ beatId: string; startSec: number; endSec: number }> } };
            actStages: Map<string, { crowds: { figureCount: number } }>;
          };
          const rt = (window as unknown as { __mehanStage: Rt }).__mehanStage;
          const beat = rt.activeLoad.wordMap.beats.find((b) => b.beatId === "b04")!;
          let figures = 0;
          rt.actStages.forEach((s) => {
            figures = Math.max(figures, s.crowds.figureCount);
          });
          const deltas: number[] = [];
          let frame = 0;
          let last = performance.now();
          const start = last;
          const tick = (now: number) => {
            deltas.push(now - last);
            last = now;
            rt.renderAt(beat.startSec + 0.2 + ((frame * (1 / 30)) % Math.max(0.5, beat.endSec - beat.startSec - 0.3)));
            frame += 1;
            if (now - start < 3000) requestAnimationFrame(tick);
            else {
              const s = deltas.slice(2).sort((a, b) => a - b);
              resolve({ fps: Math.round((frame * 1000) / (now - start)), figures, p95: +s[Math.floor(s.length * 0.95)]!.toFixed(1) });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    writeFileSync(path.join(outDir, "crowd-perf.json"), JSON.stringify(perf, null, 2));
    expect(perf.figures).toBe(200);
    expect(perf.fps, `crowd playback ${JSON.stringify(perf)}`).toBeGreaterThanOrEqual(30);
  } finally {
    await site.close();
  }
});
