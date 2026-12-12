/**
 * The app wears the vendored Mehan DS, not a look-alike: every studio token is an alias of a DS
 * token, the primitives render DS classes, and the app uses no `.mh-*` class the DS lacks.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STUDIO_CRAFT_CSS } from "../src/index.js";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(uiRoot, "..", "..");
const vendorCss = readFileSync(path.join(uiRoot, "vendor", "design-system.css"), "utf8");
const dsClasses = new Set([...vendorCss.matchAll(/\.(mh-[a-z][a-z0-9-]*)/g)].map((m) => m[1]!));

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name === "dist" ? [] : files(full, ext);
    return ext.test(e.name) ? [full] : [];
  });
}

const appSources = [...files(path.join(repoRoot, "apps", "web", "src"), /\.tsx?$/), ...files(path.join(uiRoot, "src"), /\.tsx?$/)];

describe("Mehan DS adoption", () => {
  it("studio CSS defines no colour of its own: tokens alias DS tokens", () => {
    // The only literal colour allowed is the DS backdrop tint.
    const literals = STUDIO_CRAFT_CSS.replace(/rgba\(15, 12, 10, 0\.\d+\)/g, "").match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|oklch\(|hsl\(/g) ?? [];
    expect(literals).toEqual([]);
    const defs = [...STUDIO_CRAFT_CSS.matchAll(/(--mds-[a-z0-9-]+):\s*([^;]+);/g)];
    expect(defs.length).toBeGreaterThan(40);
    const own = defs.filter(([, , v]) => !/var\(--mh-|^\d+px$|^999px$/.test(v!.trim())).map(([, k]) => k);
    expect(own).toEqual([]);
  });

  it("no Tailwind palette anywhere in the app or the UI package", () => {
    const hits = appSources.filter((f) => /--tw-[a-z]+-\d|--tw-white|--tw-black/.test(readFileSync(f, "utf8")));
    expect(hits.map((f) => path.relative(repoRoot, f))).toEqual([]);
  });

  it("primitives render DS classes; their copied CSS is gone", () => {
    const src = readFileSync(path.join(uiRoot, "src", "primitives", "index.tsx"), "utf8");
    for (const cls of ["mh-btn", "mh-btn-primary", "mh-icon-btn", "mh-seg", "mh-switch", "mh-tabs", "mh-tab", "mh-input", "mh-textarea", "mh-field", "mh-label", "mh-kbd"]) {
      expect(src, cls).toContain(cls);
    }
    expect(STUDIO_CRAFT_CSS).not.toMatch(/\.ms-(btn|icon-btn|seg|switch|tabs?|input|textarea|kbd|badge|chip|field|label|help)(?![\w-])/);
  });

  it("the app uses only `.mh-*` classes the DS has, and no copies of DS components", () => {
    const invented: string[] = [];
    for (const f of appSources.filter((x) => x.endsWith(".tsx"))) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?<![-\w])(mh-[a-z][a-z0-9-]*)/g)) {
        if (!dsClasses.has(m[1]!) && !m[1]!.startsWith("mh-studio-")) invented.push(`${path.relative(repoRoot, f)}: ${m[1]}`);
      }
      if (/\bms-(badge|chip|field|label|help)\b/.test(src)) invented.push(`${path.relative(repoRoot, f)}: copied DS class`);
    }
    expect([...new Set(invented)]).toEqual([]);
  });
});
