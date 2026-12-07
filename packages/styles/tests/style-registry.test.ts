import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MaterialRoleSchema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import {
  BUILTIN_STYLE_PACKS,
  defineStylePack,
  StylePackRegistry,
  whiteboxLabStylePack,
} from "../src/index.js";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("@mehan-studio/styles — Pluggable 1..N Registry & Semantic Material Coverage", () => {
  it("locks BUILTIN_STYLE_PACKS bidirectionally against packages/styles/src/packs/* directories", () => {
    const packsDir = path.join(pkgRoot, "src", "packs");
    const diskDirs = readdirSync(packsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b));

    const registeredIds = BUILTIN_STYLE_PACKS.map((p) => p.manifest.id).sort((a, b) =>
      a.localeCompare(b),
    );
    expect(registeredIds).toEqual(diskDirs);
    expect(registeredIds).toEqual([
      "cinema-3d",
      "illustrated-2d",
      "ink-storybook",
      "pixel-diorama",
      "whitebox-lab",
    ]);
  });

  it("constructs and disposes all 9 semantic material roles and lighting rigs cleanly across every launch pack, plus custom #6 pack registration", () => {
    const registry = new StylePackRegistry();
    for (const pack of BUILTIN_STYLE_PACKS) {
      const rig = pack.buildLighting("tense_lab", 0.4, "draft");
      expect(rig.root.children.length).toBeGreaterThan(0);

      for (const role of MaterialRoleSchema.options) {
        const mat = pack.createMaterial(role);
        expect(mat).toBeDefined();
        mat.dispose();
      }
      rig.dispose();
    }

    // Verify 1..N pluggability by registering a drop-in 6th StylePack with zero core edits
    const customPack6 = defineStylePack({
      ...whiteboxLabStylePack,
      manifest: {
        ...whiteboxLabStylePack.manifest,
        id: "blueprint-cad",
        titleEn: "Blueprint CAD",
        titleId: "Cetak Biru CAD",
      },
    });
    registry.register(customPack6);
    expect(registry.has("blueprint-cad")).toBe(true);
    expect(registry.listIds()).toHaveLength(6);
  });
});
