/**
 * F8 gate on the web path: the six reference-topic briefs (benchmarks/reference-topic-intents-v1)
 * built on the static site, every shot rendered as a still (none blank), with their contact
 * sheets saved side by side for the Owner's review: shot recipes (POV through binoculars and a
 * keyhole, first person, macro, aerial, wheel height), cut effects, HUD graphics and the look.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const outDir = path.join(repoRoot, "test-results", "f8-cinematic");
const refs = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "reference-topic-intents-v1.json"), "utf8")).intents as Record<
  string,
  { title: string; aspect: string; beats: unknown[] }
>;

interface FilmStills {
  id: string;
  labels: string[];
  spreads: number[];
  sheet: string;
  row: string[];
  /** For POV stills: the mean brightness of the corners and of the centre (a mask darkens corners). */
  povMask: Array<{ label: string; corners: number; centre: number }>;
}

async function buildFilm(page: Page, url: string, id: string): Promise<FilmStills> {
  const intent = refs[id]!;
  await page.goto(`${url}${url.includes("?") ? "&" : "?"}perf=1`);
  await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("home-new-film").click();
  await page.getByTestId("itf-idea").fill(intent.title);
  await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
  await page.getByTestId("itf-build").click();
  await expect(page.getByTestId("desk-film-line")).toContainText(intent.title.slice(0, 24), { timeout: 180_000 });
  const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
  await expect(stills.first()).toBeVisible({ timeout: 240_000 });
  await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 480_000 });
  return page.evaluate(async (filmId) => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('[data-testid="pipeline-shot-stills-grid"] li img')];
    const portrait = imgs[0] ? imgs[0].naturalHeight > imgs[0].naturalWidth : false;
    const w = portrait ? 180 : 320;
    const h = portrait ? 320 : 180;
    const cols = portrait ? 8 : 6;
    const sheet = document.createElement("canvas");
    sheet.width = w * cols;
    sheet.height = h * Math.ceil(imgs.length / cols);
    const sctx = sheet.getContext("2d")!;
    const labels: string[] = [];
    const spreads: number[] = [];
    const row: string[] = [];
    const povMask: Array<{ label: string; corners: number; centre: number }> = [];
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i]!;
      if (!img.complete) await new Promise((r) => img.addEventListener("load", r, { once: true }));
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      const lum = (x: number, y: number) => {
        const p = (y * 64 + x) * 4;
        return 0.3 * d[p]! + 0.59 * d[p + 1]! + 0.11 * d[p + 2]!;
      };
      let lo = 255;
      let hi = 0;
      for (let y = 0; y < 64; y += 1) {
        for (let x = 0; x < 64; x += 1) {
          const l = lum(x, y);
          lo = Math.min(lo, l);
          hi = Math.max(hi, l);
        }
      }
      const label = img.alt;
      labels.push(label);
      spreads.push(hi - lo);
      if (/\bpov\b/.test(label)) {
        const corners = (lum(1, 1) + lum(62, 1) + lum(1, 62) + lum(62, 62)) / 4;
        let centre = 0;
        for (let y = 28; y < 36; y += 1) for (let x = 28; x < 36; x += 1) centre += lum(x, y) / 64;
        povMask.push({ label, corners, centre });
      }
      sctx.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      sctx.fillStyle = "rgba(0,0,0,0.6)";
      sctx.fillRect((i % cols) * w, Math.floor(i / cols) * h + h - 18, w, 18);
      sctx.fillStyle = "#fff";
      sctx.font = "11px sans-serif";
      sctx.fillText(label.slice(0, 48), (i % cols) * w + 4, Math.floor(i / cols) * h + h - 5);
      if (i < 8) {
        const t = document.createElement("canvas");
        t.width = w;
        t.height = h;
        t.getContext("2d")!.drawImage(img, 0, 0, w, h);
        row.push(t.toDataURL("image/jpeg", 0.85));
      }
    }
    return { id: filmId, labels, spreads, sheet: sheet.toDataURL("image/jpeg", 0.88), row, povMask };
  }, id);
}

test("F8: six reference-topic films, every shot rendered, side by side for review", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(3_600_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  const films: FilmStills[] = [];
  try {
    for (const id of Object.keys(refs)) {
      const film = await buildFilm(page, site.url, id);
      films.push(film);
      writeFileSync(path.join(outDir, `${id}.jpg`), Buffer.from(film.sheet.split(",")[1]!, "base64"));
      await info.attach(id, { path: path.join(outDir, `${id}.jpg`), contentType: "image/jpeg" });
      // A shot per cut: the beats are cut into several shots (editing tempo).
      expect(film.labels.length, `${id} shots`).toBeGreaterThan(refs[id]!.beats.length * 1.5);
      for (const [i, s] of film.spreads.entries()) expect(s, `${id} still ${i + 1} (${film.labels[i]}) has detail`).toBeGreaterThan(30);
    }

    // Side by side: the first eight shots of every film, one row each.
    const overview = await page.evaluate(async (rows) => {
      const w = 180;
      const h = 180;
      const sheet = document.createElement("canvas");
      sheet.width = w * 8 + 220;
      sheet.height = h * rows.length;
      const ctx = sheet.getContext("2d")!;
      ctx.fillStyle = "#111";
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      for (const [r, film] of rows.entries()) {
        ctx.fillStyle = "#fff";
        ctx.font = "bold 14px sans-serif";
        ctx.fillText(film.id.replace(/^ref-/, ""), 8, r * h + h / 2);
        for (const [c, src] of film.row.entries()) {
          const img = new Image();
          img.src = src;
          await img.decode();
          const s = Math.min(w / img.width, h / img.height);
          ctx.drawImage(img, 220 + c * w + (w - img.width * s) / 2, r * h + (h - img.height * s) / 2, img.width * s, img.height * s);
        }
      }
      return sheet.toDataURL("image/jpeg", 0.88);
    }, films.map((f) => ({ id: f.id, row: f.row })));
    writeFileSync(path.join(outDir, "side-by-side.jpg"), Buffer.from(overview.split(",")[1]!, "base64"));
    await info.attach("side-by-side", { path: path.join(outDir, "side-by-side.jpg"), contentType: "image/jpeg" });
    writeFileSync(path.join(outDir, "shots.json"), JSON.stringify(films.map(({ id, labels, povMask }) => ({ id, labels, povMask })), null, 2));

    // Through the binoculars and the keyhole: the mask darkens the frame's corners.
    const povs = films.flatMap((f) => f.povMask);
    expect(povs.length).toBeGreaterThanOrEqual(3);
    for (const p of povs) expect(p.corners, `${p.label} masked`).toBeLessThan(25);
  } finally {
    await site.close();
  }
});
