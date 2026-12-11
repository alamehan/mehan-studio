import type { Page } from "@playwright/test";

/** Opens the app (which lands on the Director's Desk) and switches to the Studio tab. */
export async function gotoStudio(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.getByTestId("tab-studio").click({ timeout: 30_000 });
}
