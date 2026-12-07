import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildCatalogIndex, queryCatalog } from "../src/index.js";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("@mehan-studio/assets-core — Catalog Index Drift Lock & Search", () => {
  it("locks packages/assets-core/catalog-index.json 1:1 to buildCatalogIndex()", () => {
    const jsonPath = path.join(pkgRoot, "catalog-index.json");
    expect(existsSync(jsonPath)).toBe(true);
    const onDisk = JSON.parse(readFileSync(jsonPath, "utf8")) as unknown;
    expect(onDisk).toEqual(buildCatalogIndex());
  });

  it("filters props, costumes, stems, and SFX deterministically via queryCatalog()", () => {
    const labHits = queryCatalog("lab");
    expect(labHits.props.some((p) => p.id === "wooden-workbench")).toBe(true);
    expect(labHits.costumes.some((c) => c.id === "lab-coat-1940")).toBe(true);
  });
});
