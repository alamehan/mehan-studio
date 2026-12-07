import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  STUDIO_CRAFT_CSS,
  STUDIO_EMPTY_SCENE_META,
  STUDIO_EMPTY_SCENE_SVG,
} from "../src/index.js";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(uiRoot, "..", "..");
const studioSrcDir = path.join(repoRoot, "packages", "studio", "src");

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("@mehan-studio/ui — portfolio-v5 Flagship Craft Linter (D-32..D-58 & SG1..SG8)", () => {
  it("enforces zero raw HTML <select>/<input>/<textarea> tags and zero banned glyphs/switchers in packages/studio", () => {
    const tsxFiles = collectTsxFiles(studioSrcDir);
    expect(tsxFiles.length).toBeGreaterThan(8);

    const violations: string[] = [];
    for (const file of tsxFiles) {
      const rel = path.relative(repoRoot, file).replace(/\\/g, "/");
      const src = readFileSync(file, "utf8");

      if (/<(?:select|input|textarea)\b/.test(src)) {
        violations.push(`${rel}: contains raw <select>, <input>, or <textarea> JSX tag`);
      }
      if (src.includes("✥")) {
        violations.push(`${rel}: contains raw Unicode '✥' glyph instead of Lucide <Orbit />`);
      }
      if (src.includes("ACCENT_SWATCHES")) {
        violations.push(`${rel}: contains non-canonical rainbow ACCENT_SWATCHES header balls`);
      }
      if (src.includes("Mehan DS Surface Atmosphere")) {
        violations.push(`${rel}: contains non-canonical 'Mehan DS Surface Atmosphere' switcher`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("validates STUDIO_EMPTY_SCENE_SVG against tfscene: 1 SG1..SG8 2.5D motion diorama gates", () => {
    // SG1: Metadata + 480x240 2:1 viewBox + zero banned SVG elements
    expect(STUDIO_EMPTY_SCENE_META.tfscene).toBe(1);
    expect(STUDIO_EMPTY_SCENE_SVG).toContain('viewBox="0 0 480 240"');
    expect(/<(?:filter|feDropShadow|feGaussianBlur|image|foreignObject|text|tspan)\b/i.test(STUDIO_EMPTY_SCENE_SVG)).toBe(false);

    // SG2 & SG3: Zero hardcoded #hex or rgb()/hsl() colors; adaptive --tfe-* tokens required
    expect(/#[0-9a-fA-F]{3,8}\b/.test(STUDIO_EMPTY_SCENE_SVG)).toBe(false);
    expect(/\b(?:rgb|rgba|hsl|hsla)\s*\(/i.test(STUDIO_EMPTY_SCENE_SVG)).toBe(false);
    expect(STUDIO_EMPTY_SCENE_SVG).toContain("var(--tfe-shadow)");
    expect(STUDIO_EMPTY_SCENE_SVG).toContain("var(--tfe-card-bg)");

    // SG4: <= 20 geometric shapes
    const shapeMatches =
      STUDIO_EMPTY_SCENE_SVG.match(/<(?:rect|circle|ellipse|path|polygon|line|polyline)\b/g) ?? [];
    expect(shapeMatches.length).toBeGreaterThanOrEqual(8);
    expect(shapeMatches.length).toBeLessThanOrEqual(20);

    // SG5: No oversized baseplate <rect> covering > 55% of 480x240 (115,200 px^2)
    const rectTags = STUDIO_EMPTY_SCENE_SVG.match(/<rect\b[^>]*>/g) ?? [];
    const canvasArea = 480 * 240;
    for (const tag of rectTags) {
      const w = Number(/width="([0-9.]+)"/.exec(tag)?.[1] ?? "0");
      const h = Number(/height="([0-9.]+)"/.exec(tag)?.[1] ?? "0");
      expect((w * h) / canvasArea).toBeLessThanOrEqual(0.55);
    }

    // SG6: Declared @keyframes + prefers-reduced-motion support
    const declaredKeyframes = Array.from(
      STUDIO_EMPTY_SCENE_SVG.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)/g),
      (m) => m[1]!,
    );
    expect(declaredKeyframes.length).toBeGreaterThanOrEqual(2);
    expect(STUDIO_EMPTY_SCENE_SVG).toContain("prefers-reduced-motion: reduce");
  });

  it("enforces pure 2.5D domain mark (zero <text> monogram) and 100dvh borderless Porcelain CSS laws", () => {
    const brandSrc = readFileSync(
      path.join(uiRoot, "src", "primitives", "BrandAndEmpty.tsx"),
      "utf8",
    );
    const markFnSrc = brandSrc.slice(brandSrc.indexOf("export function MehanStudioMark"));
    expect(markFnSrc.length).toBeGreaterThan(200);
    expect(/<text\b/i.test(markFnSrc)).toBe(false);

    // Hover-only emblem animation + modal animation pause
    expect(STUDIO_CRAFT_CSS).toContain("animation-play-state: paused");
    expect(STUDIO_CRAFT_CSS).toContain("body.ms-modal-open svg *");

    // Borderless 100dvh flex-chain + unrounded scroll bodies + zero fragile calc(100dvh - ...)
    expect(STUDIO_CRAFT_CSS).not.toContain("1px dashed");
    expect(STUDIO_CRAFT_CSS).not.toContain("calc(100dvh -");
    expect(STUDIO_CRAFT_CSS).toMatch(/\.ms-scroll-body\s*\{[\s\S]*?border-radius:\s*0;/);
    expect(STUDIO_CRAFT_CSS).toContain("@media (min-width: 861px) and (min-height: 560px)");
  });
});
