/**
 * Build before shooting, on the static site: a film whose hero has no model yet reads "not
 * enough"; one round (copy the prompt, paste the AI's reply) gives the hero its model and adds a
 * thing to the area, the film is rebuilt and the preview renders again.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { SCULTA_EXAMPLE, SCULTA_EXAMPLE_LAMP } from "../../packages/pipeline/src/intent/ScultaGuide.js";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

const outDir = path.join(repoRoot, "test-results", "build-rounds");
const W = { setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" };
const intent = {
  schema: "mehan.film_intent/v3",
  title: "The clockwork owl",
  hook: "A toy that tells the time.",
  logline: "An inventor shows her clockwork owl.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "test8s",
  locations: [{ id: "workshop", ...W, place: "an inventor's workshop" }],
  cast: [],
  props: [{ id: "owl", name: "Clockwork owl automaton", importance: "hero" }],
  beats: [
    { id: "b01", narration: "This is the clockwork owl.", speaker: "narrator", visual: "The owl on the bench", function: "establish", focus: "owl", location: "workshop" },
    { id: "b02", narration: "Every hour its wings open.", speaker: "narrator", visual: "The owl opens its wings", function: "explain", focus: "owl", location: "workshop" },
  ],
};

test("Build rounds: improve the world before shooting, then shoot", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Runs once.");
  test.setTimeout(420_000);
  mkdirSync(outDir, { recursive: true });
  const site = await serveDistWeb();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(site.url).origin });
  try {
    await page.goto(site.url);
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("home-new-film").click();
    await page.getByTestId("itf-idea").fill("The clockwork owl");
    await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
    await page.getByTestId("itf-build").click();
    await expect(page.getByTestId("desk-film-line")).toContainText("clockwork owl", { timeout: 120_000 });

    // Simple surface: one meter, one line, the round buttons.
    const meter = page.getByTestId("desk-build-meter");
    await expect(meter).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("desk-build-status")).toHaveText(/Not enough|Belum cukup/);
    const before = Number(await meter.getAttribute("aria-valuenow"));
    await expect(page.getByTestId("desk-build-blockers")).toContainText("Clockwork owl automaton");

    await page.getByTestId("desk-build-copy").click();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain("build round 1");
    expect(prompt).toContain("- owl: Clockwork owl automaton");
    expect(prompt).toMatch(/- workshop: .+wants at least \d+/);
    writeFileSync(path.join(outDir, "round-1-prompt.md"), prompt);

    const reply = [
      "```json",
      JSON.stringify({
        props: [
          { id: "owl", sculpt: SCULTA_EXAMPLE_LAMP },
          { id: "tool-cart", name: "Rolling tool cart", importance: "dressing", location: "workshop", sculpt: SCULTA_EXAMPLE },
        ],
      }),
      "```",
    ].join("\n");
    await page.getByTestId("desk-build-reply").fill(reply);
    await page.getByTestId("desk-build-apply").click();
    await expect(page.getByTestId("desk-build-done")).toContainText(/1 improved, 1 added|1 diperbaiki, 1 ditambah/, { timeout: 180_000 });
    await expect(page.getByTestId("desk-build-blockers")).not.toContainText("Clockwork owl automaton");
    const after = Number(await meter.getAttribute("aria-valuenow"));
    expect(after).toBeGreaterThan(before);

    // The details are there on demand: the hero is now the AI's own model.
    await page.getByTestId("desk-build-details-trigger").click();
    await expect(page.getByTestId("desk-build-things")).toContainText(/Your AI's model|Model AI-mu/);
    await expect(page.getByTestId("desk-build-copy")).toContainText(/round 2|putaran 2/);

    // The preview renders again on the rebuilt film.
    const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li img");
    await expect(stills.first()).toBeVisible({ timeout: 240_000 });
    await page.screenshot({ path: path.join(outDir, "desk-after-round.png"), fullPage: true });

    // Shoot: approval locks the plan and opens Production.
    await page.getByTestId("desk-build-shoot").click();
    await expect(page.getByTestId("desk-step-production")).toBeVisible();
  } finally {
    await site.close();
  }
});
