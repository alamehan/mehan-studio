/**
 * F4 gate: an Indonesian film speaks with Ardi and Gadis (Edge neural voices made on this PC by
 * the studio server through Python `edge-tts`), the voices are stored with their word times, and
 * the captions sit on those times (≤ 40 ms). Skipped where Python with edge-tts is missing (CI);
 * point MSTUDIO_PYTHON at an interpreter that has it. On the static site with no PC paired, the
 * same film says plainly that it speaks with the web voice for now (never silent, never hidden).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import type { EpisodeWordMap } from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { serveDistWeb } from "./support/staticSite.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<string, Record<string, unknown>>;
const python = process.env.MSTUDIO_PYTHON?.trim() || (process.platform === "win32" ? "python" : "python3");
const hasEdge = spawnSync(python, ["-c", "import edge_tts"], { stdio: "ignore" }).status === 0;

test("F4: Indonesian film speaks with Ardi and Gadis, captions on the voice", async ({ page }, info) => {
  test.skip(!hasEdge, "Python with edge-tts is not available here.");
  test.skip(info.project.name !== "desktop-chromium", "Voice path runs once.");
  test.setTimeout(300_000);
  const ws = mkdtempSync(path.join(os.tmpdir(), "ms-f4-voices-"));
  runInitCommand(ws);
  const running = await startStudioServer({ workspaceDir: ws, port: 0 });
  try {
    await page.goto(running.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();

    const intent = {
      ...INTENTS["kitchen-day"]!,
      lang: "id",
      aspect: "9:16",
      duration: "test8s",
      title: "Roti yang bernapas",
      cast: [
        { id: "raka", name: "Raka", role: "tukang roti", look: "main", voice: "laki-laki" },
        { id: "sari", name: "Sari", role: "teman", look: "alamehan_npc", voice: "perempuan" },
      ],
      beats: [
        { id: "b01", speaker: "narrator", narration: "Kenapa roti bisa mengembang di dapur yang hangat?" },
        { id: "b02", speaker: "raka", narration: "Ragi di dalam adonan ikut bernapas, lalu adonannya naik." },
        { id: "b03", speaker: "sari", narration: "Jadi dapur yang hangat membuat ragi lebih cepat bekerja!" },
      ],
    };
    await page.getByTestId("itf-idea").fill("Kenapa roti mengembang?");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });

    const status = page.getByTestId("desk-voice-status");
    await expect(status).toHaveAttribute("data-state", "ready", { timeout: 180_000 });
    await expect(status).toContainText(/Ardi/);
    await expect(status).toContainText(/Gadis/);

    const epDir = newestFilm(ws);
    const scene = JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")) as { beats: { id: string; rawScript: string }[] };
    for (const b of scene.beats) {
      expect(existsSync(path.join(epDir, "audio", `${b.id}.wav`)), `${b.id} voice`).toBe(true);
      expect(existsSync(path.join(epDir, "audio", `${b.id}.words.json`)), `${b.id} word times`).toBe(true);
    }

    // Captions follow the stored word times: every spoken word within 40 ms.
    const wordMap = JSON.parse(readFileSync(path.join(epDir, "word-map.json"), "utf8")) as EpisodeWordMap;
    let worstMs = 0;
    for (const beat of wordMap.beats) {
      const stored = JSON.parse(readFileSync(path.join(epDir, "audio", `${beat.beatId}.words.json`), "utf8")) as { words: { startSec: number }[] };
      beat.words.forEach((w, k) => {
        const t = stored.words[k];
        if (t && w.spokenWordCount === 1) worstMs = Math.max(worstMs, Math.abs(w.startSec - (beat.startSec + t.startSec)) * 1000);
      });
    }
    await info.attach("caption-drift", { body: `${worstMs.toFixed(1)} ms`, contentType: "text/plain" });
    expect(worstMs).toBeLessThanOrEqual(40);
  } finally {
    await running.close();
    rmSync(ws, { recursive: true, force: true });
  }
});

test("F4: without a PC, an Indonesian film says it uses the web voice", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(240_000);
  const site = await serveDistWeb();
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    const intent = { ...INTENTS["kitchen-day"]!, lang: "id", aspect: "9:16", duration: "test8s", title: "Roti tanpa PC" };
    await page.getByTestId("itf-idea").fill("Kenapa roti mengembang?");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });
    const status = page.getByTestId("desk-voice-status");
    await expect(status).toHaveAttribute("data-state", "web-voice", { timeout: 120_000 });
    await expect(status).toContainText(/mstudio node/);
    await expect(page.getByTestId("desk-voice-retry")).toBeVisible();
  } finally {
    await site.close();
  }
});

test("F4: on the web with a Gemini key, Indonesian lines are spoken by Gemini (key stays local)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(240_000);
  const KEY = "AIzaE2E-fake-key-0000000000";
  // Gemini answered by a stand-in server: one second of a tone as WAV, for every line.
  const rate = 24000;
  const n = rate;
  const wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVE", 8); wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) wav.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 200 * i) / rate)), 44 + i * 2);
  const asked: Array<{ url: string; key: string | null; voice: string }> = [];
  await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const req = route.request();
    const body = JSON.parse(req.postData() ?? "{}");
    asked.push({ url: req.url(), key: req.headers()["x-goog-api-key"] ?? null, voice: body.generationConfig?.speechConfig?.voiceConfig?.voice ?? "" });
    await route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: wav.toString("base64"), mimeType: "audio/wav" } }] } }] }) });
  });
  const site = await serveDistWeb();
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    // Settings › Voice & AI: the key is saved on this device and shown masked.
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("settings-tab-voice").click();
    await page.getByTestId("settings-voice-key-input").fill(KEY);
    await page.getByTestId("settings-voice-key-save").click();
    await expect(page.getByTestId("settings-voice-key-status")).toContainText("AIza…0000");
    await expect(page.getByTestId("settings-voice-key-status")).not.toContainText(KEY);

    await page.getByTestId("tab-home").click();
    await page.getByTestId("home-new-film").click();
    const intent = { ...INTENTS["kitchen-day"]!, lang: "id", aspect: "9:16", duration: "test8s", title: "Roti dengan Gemini" };
    await page.getByTestId("itf-idea").fill("Kenapa roti mengembang?");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });
    const status = page.getByTestId("desk-voice-status");
    await expect(status).toHaveAttribute("data-state", "ready", { timeout: 120_000 });
    await expect(status).toContainText("(Gemini)");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.key === KEY && !a.url.includes(KEY) && a.url.includes("-tts:generateContent"))).toBe(true);
    expect(asked.some((a) => a.voice === "Charon" || a.voice === "Aoede")).toBe(true);
    // The key is never part of what the film saves.
    const stored = await page.evaluate(async () => {
      const all: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i)!;
        if (!k.includes("voice-key") && !k.includes("ai-connection")) all.push(localStorage.getItem(k) ?? "");
      }
      return all.join("\n");
    });
    expect(stored).not.toContain(KEY);
  } finally {
    await site.close();
  }
});

/** The film just built: the most recently written episode folder. */
function newestFilm(ws: string): string {
  const dir = path.join(ws, "episodes");
  const dirs = readdirSync(dir).map((d) => path.join(dir, d)).filter((d) => existsSync(path.join(d, "scene.json")));
  return dirs.sort((a, b) => statSync(path.join(b, "scene.json")).mtimeMs - statSync(path.join(a, "scene.json")).mtimeMs)[0]!;
}
