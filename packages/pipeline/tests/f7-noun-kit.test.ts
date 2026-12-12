import { findCatalogProp } from "@mehan-studio/assets-core";
import { describe, expect, it } from "vitest";
import { resolveIntentProp } from "../src/director/PropResolver.js";
import {
  compileKitAsset,
  installNounKit,
  matchNoun,
  NOUN_KIT_RECIPES,
  normalizeNounText,
  parseKitAssetId,
} from "../src/registries/nounKit/index.js";

describe("F7 Noun Kit recipes", () => {
  it("has unique slugs and names in both languages", () => {
    const slugs = NOUN_KIT_RECIPES.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const r of NOUN_KIT_RECIPES) {
      expect(r.en.length, r.slug).toBeGreaterThan(0);
      expect(r.id.length, r.slug).toBeGreaterThan(0);
    }
    expect(NOUN_KIT_RECIPES.length).toBeGreaterThanOrEqual(250);
  });

  it("compiles every recipe to a GLB at real size within the triangle budget", () => {
    const problems: string[] = [];
    for (const r of NOUN_KIT_RECIPES) {
      try {
        const made = compileKitAsset(`kit-${r.slug}`)!;
        const [w, h, d] = made.entry.dimensions;
        if (made.triangleCount > 14000) problems.push(`${r.slug}: ${made.triangleCount} triangles`);
        if (Math.max(w, h, d) > 16 || Math.max(w, h, d) < 0.02) problems.push(`${r.slug}: size ${w}×${h}×${d}`);
        if (made.glbBytes.byteLength < 100) problems.push(`${r.slug}: empty GLB`);
        expect(made.entry.sourceOrigin).toBe("noun_kit");
      } catch (e) {
        problems.push(`${r.slug}: ${(e as Error).message.slice(0, 200)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("paints variants: colours, materials and flags", () => {
    expect(parseKitAssetId("kit-bottle--red")?.variant).toBe("red");
    expect(parseKitAssetId("kit-bottle--klingon")).toBeNull();
    expect(parseKitAssetId("kit-flag--indonesia")?.variant).toBe("indonesia");
    expect(parseKitAssetId("kit-bottle--indonesia")).toBeNull();
    const plain = compileKitAsset("kit-flag")!;
    const indo = compileKitAsset("kit-flag--indonesia")!;
    expect(indo.entry.id).toBe("kit-flag--indonesia");
    expect(Buffer.from(indo.glbBytes).equals(Buffer.from(plain.glbBytes))).toBe(false);
  });

  it("is found by the catalog once installed", () => {
    installNounKit();
    expect(findCatalogProp("kit-teapot")?.sourceOrigin).toBe("noun_kit");
    expect(findCatalogProp("kit-not-a-thing")).toBeUndefined();
  });
});

describe("F7 lexicon (EN and ID)", () => {
  const id = (phrase: string): string | undefined => matchNoun(phrase)?.assetId;

  it("normalises reduplication, case and hyphens", () => {
    expect(normalizeNounText("Buku-Buku")).toBe("buku");
    expect(normalizeNounText("Kupu-kupu")).toBe(normalizeNounText("kupu kupu"));
  });

  it("finds the head noun: last in English, first in Indonesian", () => {
    expect(id("a red bottle")).toBe("kit-bottle--red");
    expect(id("botol kaca")).toBe("kit-bottle--glass");
    expect(id("bendera Indonesia")).toBe("kit-flag--indonesia");
    expect(id("Indonesian flag")).toBe("kit-flag--indonesia");
    expect(id("rescue dogs")).toBe("kit-dog");
    expect(id("anjing penyelamat")).toBe("kit-dog");
    expect(id("steam locomotive")).toBe("kit-steam-locomotive");
    expect(id("kereta api")).toBe("sand-locomotive-blue");
    expect(id("motor")).toBe("kit-motorcycle");
    expect(id("kapal selam")).toBe("kit-submarine");
    expect(id("tank with tracks")).toBe("kit-tank");
    expect(id("cup of tea")).toBe("ceramic-mug");
    expect(id("the moon")).toBe("kit-moon");
    expect(id("meja")).toBe("studio-desk");
    expect(id("a qwzx")).toBeUndefined();
  });

  it("resolves through the layers: kit before Sand3D, catalog names kept", () => {
    expect(resolveIntentProp("Wooden bench").source).toEqual({ type: "catalog", assetId: "park-bench" });
    const bread = resolveIntentProp("Loaf of bread");
    expect(bread.layer).toBe("ai_recipe");
    expect(bread.exact).toBe(true);
    const qwzx = resolveIntentProp("Qwzx gadget");
    expect(qwzx.layer).toBe("sand3d");
  });
});
