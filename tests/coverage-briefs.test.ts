import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface CoverageDoc {
  axes: Record<string, string[]>;
  briefs: { id: string; title: string; aspect: string; kind: string; axes: Record<string, string> }[];
}

const doc = JSON.parse(readFileSync(path.resolve(__dirname, "..", "benchmarks", "coverage-briefs-v2.json"), "utf8")) as CoverageDoc;

describe("coverage briefs (MASTER-PLAN §9)", () => {
  it("has 30 coverage briefs and 6 reference-topic briefs with unique ids", () => {
    expect(doc.briefs.filter((b) => b.kind === "coverage")).toHaveLength(30);
    expect(doc.briefs.filter((b) => b.kind === "reference-topic")).toHaveLength(6);
    expect(new Set(doc.briefs.map((b) => b.id)).size).toBe(doc.briefs.length);
  });

  it("covers every cell of every axis, with known values only", () => {
    for (const [axis, values] of Object.entries(doc.axes)) {
      const used = new Set(doc.briefs.map((b) => b.axes[axis]));
      for (const v of values) expect(used, `${axis}: ${v}`).toContain(v);
      for (const u of used) expect(values, `${axis}: unknown ${u}`).toContain(u);
    }
  });

  it("uses both the portrait and the landscape format", () => {
    const aspects = new Set(doc.briefs.map((b) => b.aspect));
    expect(aspects).toEqual(new Set(["9:16", "16:9"]));
  });
});
