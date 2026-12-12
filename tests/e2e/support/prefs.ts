import type { Page } from "@playwright/test";

/**
 * Pick the UI theme or language. Both live in Settings (General); the pick goes through Settings
 * and returns to the tab that was open.
 */
export async function pickPref(page: Page, kind: "theme" | "locale", value: string): Promise<void> {
  const top = page.getByTestId(`${kind}-${value}`);
  if (await top.isVisible()) {
    await top.click();
    return;
  }
  const selected = page.locator('[role="tab"][aria-selected="true"][data-testid^="tab-"]');
  const openTab = (await selected.count()) > 0 ? await selected.first().getAttribute("data-testid") : null;
  await page.getByTestId("settings-btn").click();
  await page.getByTestId("settings-tab-general").click();
  await page.getByTestId(`settings-${kind}-${value}`).click();
  if (openTab) await page.getByTestId(openTab).click();
}
