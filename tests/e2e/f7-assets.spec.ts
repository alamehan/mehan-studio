/**
 * F7 gate on the web path: a film of everyday and unusual nouns, named in English and
 * Indonesian, builds with a real model for every one of them (no stand-in), and its machines
 * move: a tank's tracks, a steam locomotive's wheels and coupling rods, a windmill, a waving
 * Indonesian flag, a barrier that lifts, a sign with its words (wheels and tracks turn with the
 * distance a vehicle travels; sails and cloth move always). Every shot's still is rendered
 * on the static site (none blank) and saved as a contact sheet to review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const outDir = path.join(repoRoot, "test-results", "f7-assets");
const W = { setting: "outdoor", scale: "street", timeOfDay: "morning", weather: "clear", mood: "warm" };

const intent = {
  schema: "mehan.film_intent/v3",
  title: "Things that move",
  hook: "Every thing has a model.",
  logline: "A tour of objects and the machines that move.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "full60s",
  locations: [
    { id: "yard", ...W, place: "an army yard" },
    { id: "station", ...W, place: "a railway station", scale: "village" },
    { id: "field", ...W, place: "a windy field", scale: "landscape", timeOfDay: "golden_hour" },
    { id: "kitchen", ...W, place: "a cosy kitchen", setting: "indoor", scale: "room" },
    { id: "gate", ...W, place: "a village entrance" },
    { id: "sea", ...W, place: "a sandy beach", scale: "landscape" },
  ],
  cast: [],
  props: [
    { id: "tank", name: "army tank with tracks", importance: "hero" },
    { id: "loco", name: "steam locomotive", importance: "hero" },
    { id: "barrier", name: "railroad crossing barrier", importance: "support" },
    { id: "windmill", name: "old windmill", importance: "hero" },
    { id: "flag", name: "bendera Indonesia", importance: "hero" },
    { id: "teapot", name: "teko keramik", importance: "hero" },
    { id: "cake", name: "birthday cake", importance: "support" },
    { id: "sign", name: `papan bertuliskan "Selamat Datang"`, importance: "hero" },
    { id: "lantern", name: "lentera", importance: "support" },
    { id: "octopus", name: "octopus", importance: "hero" },
    { id: "shell", name: "kerang laut", importance: "support" },
  ],
  beats: [
    { id: "b01", narration: "A tank rolls on its tracks.", speaker: "narrator", visual: "The tank crawls across the yard", function: "establish", focus: "tank", location: "yard" },
    { id: "b02", narration: "The steam engine pulls in; its rods turn the wheels.", speaker: "narrator", visual: "The locomotive's coupling rods drive the wheels", function: "explain", focus: "loco", location: "station" },
    { id: "b03", narration: "The barrier lifts, and the road opens.", speaker: "narrator", visual: "The crossing barrier lifts", function: "reveal", focus: "barrier", location: "station" },
    { id: "b04", narration: "The wind turns the old mill; the flag waves.", speaker: "narrator", visual: "Windmill sails turn while the red and white flag waves", function: "explain", focus: "windmill", location: "field" },
    { id: "b05", narration: "Tea, cake and a warm lantern.", speaker: "narrator", visual: "A teapot beside a birthday cake and a lantern", function: "introduce", focus: "teapot", location: "kitchen" },
    { id: "b06", narration: "Welcome to the village.", speaker: "narrator", visual: "A sign at the village entrance", function: "introduce", focus: "sign", location: "gate" },
    { id: "b07", narration: "On the beach, an octopus finds a shell.", speaker: "narrator", visual: "An octopus beside a seashell on the sand", function: "outro", focus: "octopus", location: "sea" },
  ],
};

test("F7: every noun has a real model on the web path; machines move", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(480_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  try {
    await page.goto(`${site.url}${site.url.includes("?") ? "&" : "?"}perf=1`);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("Things that move");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("Things that move", { timeout: 120_000 });
    // No stand-in: every object resolved to a real model (library, catalog or Noun Kit recipe).
    await expect(page.getByTestId("desk-pre-standins")).toHaveText(/Every object has a real model|Semua objek sudah punya model asli/);

    const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
    await expect(stills.first()).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 300_000 });
    expect(await stills.count()).toBeGreaterThanOrEqual(intent.beats.length);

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

    // The machines move in the real stage: kit parts with a mechanism change pose over time.
    await page.getByTestId("tab-studio").click();
    await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    const moving = await page.evaluate(() => {
      type Obj = {
        name: string;
        userData: Record<string, unknown>;
        children: Obj[];
        quaternion: { toArray(): number[] };
        position: { toArray(): number[] };
        geometry?: { attributes?: { position?: { array: ArrayLike<number> } } };
      };
      type Rt = {
        renderAt(t: number): void;
        activeLoad: { wordMap: { beats: Array<{ beatId: string; startSec: number; endSec: number }> } };
        actStages: Map<string, { group: Obj }>;
      };
      const rt = (window as unknown as { __mehanStage: Rt }).__mehanStage;
      const firstVerts = (o: Obj): string => {
        const g = o.geometry?.attributes?.position?.array;
        if (g) return Array.from(g).slice(0, 60).map((v) => v.toFixed(3)).join(",");
        for (const c of o.children ?? []) {
          const v = firstVerts(c);
          if (v) return v;
        }
        return "";
      };
      // Every part that moves on its own, with its pose (and, for cloth, its first vertices).
      const snapshot = (): string[] => {
        const out: string[] = [];
        const walk = (o: Obj) => {
          if (o.userData?.mech) {
            const pose = [...o.position.toArray(), ...o.quaternion.toArray()].map((v) => v.toFixed(4)).join(",");
            out.push(`${String(o.userData.mech)}|${pose}|${o.userData.mech === "wave" ? firstVerts(o) : ""}`);
          }
          for (const c of o.children ?? []) walk(c);
        };
        rt.actStages.forEach((s) => walk(s.group));
        return out;
      };
      const beats = rt.activeLoad.wordMap.beats;
      const kinds = (list: string[]) => list.map((v) => v.split("|")[0]!);
      const results: Record<string, { parts: string[]; changed: string[] }> = {};
      for (const id of ["b01", "b02", "b04"]) {
        const b = beats.find((x) => x.beatId === id)!;
        rt.renderAt(b.startSec + 0.3);
        const a = snapshot();
        rt.renderAt(b.startSec + 1.1);
        const z = snapshot();
        results[id] = { parts: [...new Set(kinds(a))].sort(), changed: [...new Set(kinds(a.filter((v, i) => v !== z[i])))].sort() };
      }
      return results;
    });
    writeFileSync(path.join(outDir, "mechanisms.json"), JSON.stringify(moving, null, 2));
    // The rigs are in the stage: tank tracks, wheels and coupling rods (they turn with the
    // distance a vehicle travels), windmill sails and a flag's cloth (always moving).
    expect(moving.b01!.parts).toEqual(expect.arrayContaining(["spin", "tread"]));
    expect(moving.b02!.parts).toEqual(expect.arrayContaining(["crank", "spin"]));
    // In the windy field the sails turn and the flag waves while the shot plays.
    expect(moving.b04!.changed).toEqual(expect.arrayContaining(["spin", "wave"]));
  } finally {
    await site.close();
  }
});
