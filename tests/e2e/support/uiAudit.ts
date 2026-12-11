/**
 * UI audit helpers for the P6 gate: WCAG 2.1 AA (axe) and horizontal overflow.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

export interface AxeFinding {
  id: string;
  impact: string | null | undefined;
  help: string;
  targets: string[];
}

/** WCAG 2.0/2.1 A and AA violations on the page as it is now. */
export async function axeAA(page: Page): Promise<AxeFinding[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.slice(0, 6).map((n) => n.target.join(" ")),
  }));
}

/**
 * Visible elements that reach past the viewport's left or right edge, ignoring those inside a
 * container that scrolls sideways on purpose (a tab strip, a filmstrip). Content cut off by an
 * `overflow: hidden` parent counts: the reader cannot reach it.
 */
export async function overflowOffenders(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) {
      out.push(`document scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    }
    const scrollsX = (el: Element): boolean => {
      for (let p: Element | null = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth) return true;
      }
      return false;
    };
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.position === "fixed" && cs.opacity === "0") continue;
      if (r.right <= vw + 0.5 && r.left >= -0.5) continue;
      if (el.closest("[aria-hidden='true'], .ms-visually-hidden, .sr-only")) continue;
      if (scrollsX(el)) continue;
      const id = el.getAttribute("data-testid") ?? el.id ?? "";
      out.push(`${el.tagName.toLowerCase()}${id ? `[${id}]` : ""}.${String(el.className).slice(0, 40)} ${Math.round(r.left)}..${Math.round(r.right)} > ${vw}`);
      if (out.length > 12) break;
    }
    return out;
  });
}

/**
 * Choice controls (segmented groups, tab strips inside panels) whose options do not all fit:
 * an option hidden behind a sideways scroll is a control the reader may never find.
 */
export async function clippedControls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>(".ms-seg"))
      .filter((el) => el.getClientRects().length > 0 && el.scrollWidth > el.clientWidth + 1)
      .map((el) => `${el.getAttribute("aria-label") ?? el.className} ${el.scrollWidth} > ${el.clientWidth}`),
  );
}
