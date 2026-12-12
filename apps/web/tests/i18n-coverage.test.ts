/**
 * i18n coverage: every word the UI shows or reads aloud exists in English and Indonesian.
 *  1. No JSX text node carries words outside the copy tables (names and key caps excepted).
 *  2. No accessible name, label or title is an English-only literal.
 *  3. The copy tables have the same entries in both languages and none is empty.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BRAND_COPY } from "../src/i18n/brandCopy.js";
import { DESK_COPY } from "../src/i18n/deskCopy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..", "src");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

/** Proper names and key caps read the same in both languages. */
const SAME_IN_BOTH = new Set(["Mehan Studio", "Space", "Esc", "Prompt Kit", "JSON", "Watermark", "127.0.0.1 Localhost"]);

describe("i18n coverage", () => {
  const files = walk(src).map((f) => ({ rel: path.relative(src, f).split(path.sep).join("/"), text: readFileSync(f, "utf8") }));

  it("shows no English-only JSX text", () => {
    const offenders: string[] = [];
    for (const { rel, text } of files) {
      text.split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/>([^<>{}]*[A-Za-z]{2}[^<>{}]*)</g)) {
          if (line[(m.index ?? 0) - 1] === "=") continue; // `=> Promise<…>` is a type, not text
          const t = m[1]!.trim();
          if (t && !SAME_IN_BOTH.has(t) && !/^[=&|?:]/.test(t)) offenders.push(`${rel}:${i + 1}: ${t}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("has no English-only accessible names, labels or titles", () => {
    const offenders: string[] = [];
    for (const { rel, text } of files) {
      text.split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/\b(ariaLabel|aria-label|label|title)="([A-Za-z][^"]*)"/g)) {
          if (!SAME_IN_BOTH.has(m[2]!)) offenders.push(`${rel}:${i + 1}: ${m[1]}="${m[2]}"`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("keeps every copy table complete in both languages", () => {
    const leaves = (v: unknown, prefix = ""): string[] =>
      v && typeof v === "object"
        ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => leaves(x, prefix ? `${prefix}.${k}` : k))
        : [`${prefix}:${typeof v === "string" ? (v.trim() ? "text" : "EMPTY") : typeof v}`];
    for (const table of [DESK_COPY, BRAND_COPY] as const) {
      const en = leaves(table.en);
      expect(leaves(table.id)).toEqual(en);
      expect(en.filter((l) => l.endsWith(":EMPTY"))).toEqual([]);
    }
  });
});
