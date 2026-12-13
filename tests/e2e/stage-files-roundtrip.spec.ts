/**
 * The stage files path, on the static site, as the Owner uses it: Stage 4 copies a prompt with the
 * exact shapes and the film's own scene, takes a flat timeline-shaped AI reply (the Owner's real
 * one) and applies it; Stage 5 copies a prompt with every line and applies tightened lines.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const W = { setting: "outdoor", scale: "street", timeOfDay: "noon", weather: "clear", mood: "bright" };
const intent = {
  schema: "mehan.film_intent/v3",
  title: "Why physics matters",
  hook: "Physics runs the world.",
  logline: "A host shows why physics matters.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "test8s",
  locations: [{ id: "yard", ...W, place: "a rail yard" }],
  cast: [],
  props: [{ id: "loco", name: "Locomotive", importance: "hero" }],
  beats: [
    { id: "b01", narration: "Physics is not just formulas.", speaker: "narrator", visual: "A board of formulas", function: "establish", focus: "loco", location: "yard" },
    { id: "b02", narration: "It is how the world works.", speaker: "narrator", visual: "The locomotive", function: "explain", focus: "loco", location: "yard" },
  ],
};

test("Stage files: Stage 4 takes a flat AI reply, Stage 5 takes tightened lines", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(300_000);
  const site = await serveDistWeb();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(site.url).origin });
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("Why physics matters");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText(/physics/i, { timeout: 120_000 });

    const trigger = page.getByTestId("desk-advanced-trigger");
    if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();

    // Stage 4: the prompt carries the exact shapes and the film's own scene.json.
    await page.getByTestId("pipeline-stage-card-scene").click();
    await page.getByTestId("pipeline-copy-prompt-btn").click();
    const prompt4 = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt4).toContain("Exact shapes");
    expect(prompt4).toContain('"framing": { "kind": "manual"');
    expect(prompt4).toContain('"schemaVersion":1');

    const reply = readFileSync(path.join(repoRoot, "apps/web/tests/fixtures/flat-scene-reply.json"), "utf8");
    await page.getByTestId("pipeline-paste-textarea").fill(`\`\`\`json\n${reply}\n\`\`\``);
    await page.getByTestId("pipeline-import-reply-btn").click();
    await expect(page.getByTestId("pipeline-import-success")).toBeVisible({ timeout: 90_000 });

    // Stage 5: the prompt lists every line; a reply of tightened lines applies.
    await page.getByTestId("pipeline-stage-card-voice").click();
    await page.getByTestId("pipeline-copy-prompt-btn").click();
    const prompt5 = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt5).toContain("- b01 (narrator): Banyak orang mengira");
    await page.getByTestId("pipeline-voice-paste").fill('```json\n{ "beats": [ { "id": "b01", "rawScript": "Fisika bukan cuma hafalan rumus." } ] }\n```');
    await page.getByTestId("pipeline-voice-apply").click();
    await expect(page.getByTestId("pipeline-voice-note")).toContainText(/1 line\(s\) changed|1 baris diganti/, { timeout: 60_000 });
  } finally {
    await site.close();
  }
});
