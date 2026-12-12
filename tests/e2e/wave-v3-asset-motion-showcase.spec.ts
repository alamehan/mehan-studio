import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInitCommand } from "@mehan-studio/cli";
import { startStudioServer } from "@mehan-studio/studio";
import { expect, test } from "@playwright/test";
import { pickPref } from "./support/prefs.js";
import { gotoStudio } from "./support/gotoStudio.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const shotsDir = path.join(repoRoot, ".ops", "wave-v3-shots");

const SAMPLE_VIOLIN_USDA = `#usda 1.0
(
    defaultPrim = "ViolinAsset"
    metersPerUnit = 1
    upAxis = "Z"
)
def Xform "ViolinAsset"
{
    def Scope "Geometry"
    {
        def Xform "body_link"
        {
            double3 xformOp:translate = (0, 0, 0)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "ViolinMesh" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                rel material:binding = </ViolinAsset/Looks/wood__8b4513>
                int[] faceVertexCounts = [4, 4]
                int[] faceVertexIndices = [0, 1, 2, 3, 4, 5, 6, 7]
                point3f[] points = [(-0.14, -0.05, 0), (0.14, -0.05, 0), (0.14, 0.05, 0.32), (-0.14, 0.05, 0.32), (-0.08, -0.04, 0.32), (0.08, -0.04, 0.32), (0.08, 0.04, 0.62), (-0.08, 0.04, 0.62)]
            }
        }
    }
    def Scope "Looks"
    {
        def Material "wood__8b4513"
        {
            def Shader "PBR"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.58, 0.28, 0.12)
                float inputs:roughness = 0.42
            }
        }
    }
}`;

test("Iteration V3 E2E: 75-Prop Local Bank, 64+16 3D Audition Stage, Permanent Pin-to-Bank & 3-Mode Asset Policy (EN/ID, Light/Dark, Desktop/Mobile)", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  mkdirSync(shotsDir, { recursive: true });
  const isMobile = testInfo.project.name === "mobile-chromium";
  const projectTag = isMobile ? "mobile" : "desktop";

  const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), `ms-v3-showcase-${projectTag}-`));
  try {
    const { createdStarterEpisode } = runInitCommand(tmpWorkspace);
    const epDir = path.join(tmpWorkspace, "episodes", createdStarterEpisode);
    const running = await startStudioServer({ workspaceDir: tmpWorkspace, port: 0 });

    try {
      const rawHtml = await (await fetch(running.url)).text();
      const csrfMatch = /<meta\s+name="ms-csrf"\s+content="([0-9a-f]{64})"/i.exec(rawHtml);
      expect(csrfMatch).not.toBeNull();
      const csrfToken = csrfMatch![1]!;

      await gotoStudio(page, running.url);
      await expect(page.getByTestId("panel-studio")).toBeVisible();

      // 1. Navigate to Assets (`Bank Aset`) Showcase Tab & verify 0px horizontal overflow
      await page.getByTestId("tab-assets").click();
      await expect(page.getByTestId("panel-assets")).toBeVisible();
      await expect(page.getByTestId("audition-webgl-canvas")).toBeVisible();

      const overflowCheck = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);

      // Wait for at least 1 rendered frame on the Single-Context 60fps 3D Audition Stage
      await expect
        .poll(async () =>
          Number(
            (await page
              .getByTestId("audition-webgl-canvas")
              .getAttribute("data-audition-frame")) ?? "0",
          ),
        )
        .toBeGreaterThan(0);

      // 2. Audition Motions Pillar (`Smart Seat` auto-chair + fuzzy bilingual search + On-Demand `Apply to Beat`)
      await page.getByTestId("assets-subview-motions").click();
      await page.getByTestId("motion-search-input").fill("ketik");
      await expect(page.getByTestId("motion-chip-sit_work")).toBeVisible();
      await page.getByTestId("motion-chip-sit_work").click();
      await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
        "data-audition-seated",
        "true",
      );
      await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
        "data-audition-clip",
        "sit_work",
      );

      await page.getByTestId("motion-search-input").fill("");
      await page.getByTestId("motion-chip-point_up_idea").click();
      await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
        "data-audition-clip",
        "point_up_idea",
      );
      await page.waitForTimeout(450);

      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-en-light-assets-characters.png`),
        fullPage: false,
      });

      await page.getByTestId("motion-apply-beat-collapsible-trigger").click();
      await page.getByTestId("apply-motion-to-beat-btn").click();
      await expect(page.getByTestId("studio-toast")).toContainText("point_up_idea");

      const sceneAfterClip = JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8"));
      expect(sceneAfterClip.beats[0].actions[0].clip).toBe("point_up_idea");

      // 3. Return to `Asset Library` (`3D Objects`) & test Calm Surface Motion + `+ Add to Scene`
      await page.getByTestId("tab-assets").click();
      await expect(page.getByTestId("panel-assets")).toBeVisible();
      await page.getByTestId("assets-subview-objects").click();
      await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
        "data-audition-mode",
        "objects",
      );
      await page.getByTestId("local-prop-search-input").fill("trophy");
      await expect(page.getByTestId("prop-bank-card-trophy-cup")).toBeVisible();
      await page.getByTestId("prop-bank-card-trophy-cup").click();
      await expect(page.getByTestId("audition-webgl-canvas")).toHaveAttribute(
        "data-audition-prop",
        "trophy-cup",
      );

      await page.getByTestId("audition-object-motion-drop_bounce").click();
      await expect(page.getByTestId("audition-object-motion-drop_bounce")).toHaveClass(
        /is-active/,
      );

      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-en-light-assets-props.png`),
        fullPage: false,
      });

      // Switch to Dark + Bahasa Indonesia (`ID`) and capture bilingual visual QA screenshots
      await pickPref(page, "theme", "dark");
      await pickPref(page, "locale", "id");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(page.locator("html")).toHaveAttribute("lang", "id");

      const idDarkOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(idDarkOverflow.scrollWidth).toBeLessThanOrEqual(idDarkOverflow.innerWidth);

      await page.screenshot({
        path: path.join(shotsDir, `${projectTag}-id-dark-assets-props.png`),
        fullPage: false,
      });

      // Add `trophy-cup` with `drop_bounce` formula into active scene!
      await page.getByTestId("audition-add-prop-btn").click();
      await expect(page.getByTestId("panel-studio")).toBeVisible();

      const sceneAfterAddProp = JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8"));
      const stagePropsAfterAdd =
        Array.isArray(sceneAfterAddProp.scenes) && sceneAfterAddProp.scenes.length > 0
          ? sceneAfterAddProp.scenes[0].props
          : sceneAfterAddProp.props;
      const addedTrophy = stagePropsAfterAdd.find(
        (p: { source?: { type?: string; assetId?: string } }) =>
          p.source?.type === "catalog" && p.source?.assetId === "trophy-cup",
      );
      expect(addedTrophy).toBeDefined();
      expect(
        sceneAfterAddProp.beats[0].propActions.some(
          (pa: { propId?: string; motion?: string }) =>
            pa.propId === addedTrophy.id && pa.motion === "drop_bounce",
        ),
      ).toBe(true);

      // 4. Desktop-only: Pin a Sand3D USDA asset permanently to `custom-library/asset-bank/` & create a `local_only` film (`0` external requests!)
      if (!isMobile) {
        const pinResp = await fetch(`${running.url}/__studio/api/asset-bank/pin`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Studio-Token": csrfToken,
          },
          body: JSON.stringify({
            title: "concert_violin",
            customId: "bank-concert-violin",
            customTitleEn: "Concert Violin",
            customTitleId: "Biola Konser",
            dataset: "sand3d-objaverse",
            entryId: "violin-e2e-01",
            usdaText: SAMPLE_VIOLIN_USDA,
          }),
        });
        expect(pinResp.status).toBe(200);
        const pinJson = (await pinResp.json()) as { ok: boolean };
        expect(pinJson.ok).toBe(true);

        expect(
          existsSync(
            path.join(tmpWorkspace, "custom-library", "asset-bank", "bank-manifest.json"),
          ),
        ).toBe(true);
        expect(
          existsSync(
            path.join(
              tmpWorkspace,
              "custom-library",
              "asset-bank",
              "glb",
              "bank-concert-violin.glb",
            ),
          ),
        ).toBe(true);

        // Reload page -> verify pinned asset appears under `Built-in & Saved` offline!
        await page.reload();
        await page.getByTestId("tab-assets").click();
        await page.getByTestId("assets-subview-objects").click();
        await page.getByTestId("prop-filter-builtin").click();
        await expect(page.getByTestId("prop-bank-card-bank-concert-violin")).toBeVisible();

        // Return to Studio tab (where film creation button lives in the Context-Aware Topbar!)
        await page.getByTestId("tab-studio").click();
        await expect(page.getByTestId("panel-studio")).toBeVisible();

        // Create a new film under `Local Bank Only` (`local_only`) mentioning violin, sofa & helicopter
        let externalHuggingFaceCalls = 0;
        page.on("request", (req) => {
          if (req.url().includes("huggingface.co")) {
            externalHuggingFaceCalls += 1;
          }
        });

        await page.getByTestId("new-film-btn").click();
        await expect(page.getByTestId("new-film-dialog")).toBeVisible();
        await page.getByTestId("new-film-duration-short15s").click();
        await page.getByTestId("new-film-director-details-trigger").click();
        await page.getByTestId("new-film-slug-input").fill("offline-bank-story");
        await page.getByTestId("new-film-asset-policy-local_only").click();
        await page
          .getByTestId("new-film-prompt-input")
          .fill("A musician plays a violin beside a sofa and a helicopter.");
        await page.getByTestId("new-film-create-submit").click();

        // The film is saved when the dialog closes (the Studio panel is visible behind it already).
        await expect(page.getByTestId("new-film-dialog")).toHaveCount(0, { timeout: 90_000 });
        await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 30_000 });
        expect(externalHuggingFaceCalls).toBe(0);

        const offlineFilmScene = JSON.parse(
          readFileSync(
            path.join(tmpWorkspace, "episodes", "offline-bank-story", "scene.json"),
            "utf8",
          ),
        );
        const offlineProps =
          Array.isArray(offlineFilmScene.scenes) && offlineFilmScene.scenes.length > 0
            ? offlineFilmScene.scenes.flatMap((s: { props: unknown[] }) => s.props)
            : offlineFilmScene.props;
        expect(offlineFilmScene.assetPolicy).toBe("local_only");
        expect(
          offlineProps.every(
            (p: { source?: { type?: string } }) => p.source?.type === "catalog",
          ),
        ).toBe(true);
        expect(
          offlineProps.some(
            (p: { source?: { assetId?: string } }) =>
              p.source?.assetId === "bank-concert-violin",
          ),
        ).toBe(true);
      }
    } finally {
      await running.close();
    }
  } finally {
    rmSync(tmpWorkspace, { recursive: true, force: true });
  }
});
