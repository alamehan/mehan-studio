import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveIntentProp } from "../src/director/PropResolver.js";

/**
 * F7 gate: at least 90 % of the nouns films ask for resolve to a real model (the Owner's library,
 * the catalog or a Noun Kit recipe), offline, with no stand-in.
 */

const bench = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/nouns-v1.json"), "utf8")) as {
  en: Record<string, string[]>;
  id: string[];
  round2: { en: string[]; id: string[] };
  unseen: { en: string[]; id: string[] };
};
const intents = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")) as {
  intents: Record<string, { props?: Array<{ name: string }> }> | Array<{ props?: Array<{ name: string }> }>;
};
const intentProps = (Array.isArray(intents.intents) ? intents.intents : Object.values(intents.intents)).flatMap((i) => (i.props ?? []).map((p) => p.name));

function measure(nouns: string[]): { rate: number; misses: string[] } {
  const misses = nouns.filter((n) => {
    const r = resolveIntentProp(n, undefined, { assetPolicy: "local_only" });
    return !(r.exact && (r.layer === "library" || r.layer === "catalog" || r.layer === "ai_recipe"));
  });
  return { rate: 1 - misses.length / nouns.length, misses };
}

describe("F7 asset gate: nouns resolve without a stand-in", () => {
  const en = Object.values(bench.en).flat();

  it("English nouns of the 36 coverage briefs", () => {
    const { rate, misses } = measure(en);
    console.info(`EN ${en.length} nouns: ${(rate * 100).toFixed(1)}% resolved; misses: ${misses.join(", ")}`);
    expect(rate).toBeGreaterThanOrEqual(0.9);
  });

  it("Indonesian nouns", () => {
    const { rate, misses } = measure(bench.id);
    console.info(`ID ${bench.id.length} nouns: ${(rate * 100).toFixed(1)}% resolved; misses: ${misses.join(", ")}`);
    expect(rate).toBeGreaterThanOrEqual(0.9);
  });

  it("every prop of the film-intent corpus", () => {
    const { rate, misses } = measure(intentProps);
    console.info(`Film props ${intentProps.length}: ${(rate * 100).toFixed(1)}% resolved; misses: ${misses.join(", ")}`);
    expect(rate).toBeGreaterThanOrEqual(0.9);
  });

  it("the second list (used to grow the kit) stays covered", () => {
    const { rate, misses } = measure([...bench.round2.en, ...bench.round2.id]);
    expect(misses).toEqual([]);
    expect(rate).toBe(1);
  });

  it("unseen nouns: reported, and never below the first measure (63 %)", () => {
    const { rate, misses } = measure([...bench.unseen.en, ...bench.unseen.id]);
    console.info(`Unseen ${bench.unseen.en.length + bench.unseen.id.length} nouns: ${(rate * 100).toFixed(1)}%; misses: ${misses.join(", ")}`);
    expect(rate).toBeGreaterThanOrEqual(0.62);
  });

  it("every brief on its own stays at or above 75 %", () => {
    const weak = Object.entries(bench.en)
      .map(([id, nouns]) => ({ id, ...measure(nouns) }))
      .filter((b) => b.rate < 0.75)
      .map((b) => `${b.id} ${(b.rate * 100).toFixed(0)}% (${b.misses.join(", ")})`);
    expect(weak).toEqual([]);
  });
});
