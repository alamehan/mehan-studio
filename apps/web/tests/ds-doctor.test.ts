/**
 * DS doctor: the Studio's chrome speaks only Mehan DS.
 *  1. Every CSS custom property the Studio or `@mehan-studio/ui` reads is defined: by the
 *     vendored Mehan DS bundle, the craft layer, or code that sets it at runtime. (Undefined names
 *     silently fall back to nothing: invisible borders, unreadable text in dark mode.)
 *  2. UI chrome sets no raw colours (`#hex`, `rgb()`, `rgba()`) in inline styles; it uses DS
 *     tokens and classes, so light, dark and every accent stay in step. Exempt: the 3D viewport
 *     overlays (drawn over the film image, not the UI theme) and content data (a palette of
 *     material colours a user picks from is data, not chrome).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const studioSrc = path.resolve(here, "..", "src");
const repoRoot = path.resolve(here, "..", "..", "..");
const uiRoot = path.join(repoRoot, "packages", "ui");

function walk(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

const sources = [...walk(studioSrc, [".ts", ".tsx"]), ...walk(path.join(uiRoot, "src"), [".ts", ".tsx"])];

describe("DS doctor", () => {
  it("every CSS custom property read by the Studio is defined", () => {
    const defined = new Set<string>();
    const definers = [path.join(uiRoot, "vendor", "design-system.css"), ...sources];
    for (const file of definers) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]!);
      for (const m of text.matchAll(/setProperty\(\s*["'`](--[a-z0-9-]+)/g)) defined.add(m[1]!);
    }
    const missing: string[] = [];
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/var\((--[a-z0-9-]+)/g)) {
        if (!defined.has(m[1]!)) missing.push(`${path.relative(repoRoot, file)}: ${m[1]}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("UI chrome uses DS tokens, not raw colours, in inline styles", () => {
    const rawColourStyle =
      /\b(color|background|backgroundColor|border|borderColor|borderTop|borderBottom|borderLeft|borderRight|boxShadow|outline|fill|stroke)\s*:\s*[^,\n]*?["'`](#[0-9a-fA-F]{3,8}|rgba?\()/;
    const offenders: string[] = [];
    for (const file of walk(studioSrc, [".tsx"])) {
      const rel = path.relative(studioSrc, file).split(path.sep).join("/");
      if (rel.startsWith("viewport/")) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (rawColourStyle.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
