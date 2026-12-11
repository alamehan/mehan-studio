/**
 * P6 gate: the Director's Desk on Mehan DS, on a desktop (1366×900) and a phone (375×812).
 *
 *  1. One front door: New Film leads to the Desk's step 1; an idea and a pasted AI plan become a
 *     film; Autopilot renders every shot's still and opens Review; the project file downloads.
 *  2. Every screen (the Desk with its stage files open, the Studio, the Asset Library) in light
 *     and dark, English and Indonesian: zero WCAG 2.1 AA violations (axe), zero horizontal
 *     overflow, and no choice control with options hidden off its edge.
 *
 * Runs against the static web app (`dist-web/`, as GitHub Pages serves it): `pnpm build:web`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";
import { axeAA, clippedControls, overflowOffenders } from "./support/uiAudit.js";

const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<
  string,
  { title: string; aspect: string }
>;

let site: Awaited<ReturnType<typeof serveDistWeb>>;
test.beforeAll(async () => {
  site = await serveDistWeb();
});
test.afterAll(async () => {
  await site?.close();
});

async function open(page: Page): Promise<void> {
  await page.goto(site.url);
  await expect(page.getByTestId("studio-info-btn")).toBeVisible({ timeout: 30_000 });
}

test("P6: one front door, idea to reviewed film on the Director's Desk", async ({ page }, info) => {
  test.setTimeout(240_000);
  await open(page);

  // 1. The app opens on the Desk; the Studio's New Film leads back to its step 1, idea field ready.
  await expect(page.getByTestId("directors-desk")).toBeVisible();
  await expect(page.getByTestId("new-film-btn")).toHaveCount(0);
  await page.getByTestId("tab-studio").click();
  await page.getByTestId("new-film-btn").click();
  await expect(page.getByTestId("new-film-pipeline-preview").locator("li")).toHaveCount(4);
  await page.getByTestId("new-film-open-desk").click();
  await expect(page.getByTestId("directors-desk")).toBeVisible();
  await expect(page.getByTestId("desk-rail").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("itf-idea")).toBeFocused();

  // 2. Idea and a plan from "any chat AI" (Express): the prompt is ready once there is an idea.
  const intent = { ...INTENTS["kitchen-day"]!, aspect: info.project.name.startsWith("mobile") ? "9:16" : "16:9" };
  await page.getByTestId("itf-idea").fill("Why does bread rise in a warm kitchen?");
  await expect(page.getByTestId("itf-copy-prompt")).toBeEnabled();
  await page.getByTestId("itf-reply").fill(`Here is the plan:\n\`\`\`json\n${JSON.stringify(intent, null, 2)}\n\`\`\``);
  await expect(page.getByTestId("desk-autopilot")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("itf-build").click();

  // 3. Autopilot: the film is built, every shot's still rendered, Review open.
  await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 60_000 });
  const stills = page.getByTestId("pipeline-shot-stills-grid").locator("li");
  await expect(stills.first()).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 120_000 });
  expect(await stills.count()).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("desk-rail-idea")).toHaveClass(/is-done/);
  await expect(page.getByTestId("desk-rail-plan")).toHaveClass(/is-done/);
  await expect(page.getByTestId("desk-rail-review")).toHaveClass(/is-done/);
  await expect(page.getByTestId("desk-rail-review")).toHaveAttribute("aria-current", "step");
  await expect(stills.first().locator("img")).toHaveAttribute("alt", /Shot 1/);

  // 4. Export: the project file downloads; the Final export is ready to start.
  const download = page.waitForEvent("download");
  await page.getByTestId("desk-save-project").click();
  expect((await download).suggestedFilename()).toMatch(/\.mehan$/);
  await expect(page.getByTestId("desk-export-mp4")).toBeEnabled();

  // 5. Stage files stay one fold away; their checks stage points back to Review.
  await page.getByTestId("desk-advanced-trigger").click();
  await page.getByTestId("pipeline-stage-card-qa").click();
  await expect(page.getByTestId("pipeline-qa-pointer")).toBeVisible();
  // A chatty, unrecognised reply on the scene stage reads as "will be repaired", and a long
  // status never widens the page (it once zoomed the phone layout out of reach).
  await page.getByTestId("pipeline-stage-card-scene").click();
  await page.getByTestId("pipeline-paste-textarea").fill('Here you go:\n```json\n{ "styleId": "pixel-diorama", "beats": [ { "id": "b01", }, ], }\n```');
  await expect(page.getByTestId("pipeline-paste-kind")).toHaveClass(/is-primary/);
  expect(await overflowOffenders(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && window.innerWidth <= screen.width)).toBe(true);
  await page.getByTestId("pipeline-paste-textarea").fill("");

  // 6. From Review straight into the Studio on that film.
  await page.getByTestId("desk-open-studio").click();
  await expect(page.getByTestId("panel-studio")).toBeVisible();
});

test("P6: every screen, light and dark, EN and ID: axe AA, no overflow, no clipped controls", async ({ page }, info) => {
  test.setTimeout(300_000);
  await open(page);
  const problems: string[] = [];

  for (const theme of ["light", "dark"] as const) {
    for (const locale of ["en", "id"] as const) {
      await page.getByTestId(`theme-${theme}`).click();
      await page.getByTestId(`locale-${locale}`).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);

      for (const tab of ["pipeline", "studio", "assets"] as const) {
        await page.getByTestId(`tab-${tab}`).click();
        if (tab === "pipeline") {
          await expect(page.getByTestId("directors-desk")).toBeVisible();
          await expect(page.locator("#desk-title")).toHaveText(locale === "id" ? "Meja Sutradara" : "Director's Desk");
          const trigger = page.getByTestId("desk-advanced-trigger");
          if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
          await expect(page.getByTestId("pipeline-dashboard")).toBeVisible();
        }
        await page.waitForTimeout(700);
        const where = `${info.project.name} ${theme} ${locale} ${tab}`;
        for (const v of await axeAA(page)) problems.push(`${where} axe ${v.id} (${v.impact}): ${v.help} :: ${v.targets.join(" | ")}`);
        for (const o of await overflowOffenders(page)) problems.push(`${where} overflow ${o}`);
        for (const c of await clippedControls(page)) problems.push(`${where} clipped ${c}`);
      }
    }
  }
  expect(problems).toEqual([]);
});
