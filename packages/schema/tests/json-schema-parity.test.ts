import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildGeneratedJsonSchemas } from "../scripts/generate-json-schemas.js";
import { BrandConfigSchema, ChannelBrandSchema } from "../src/index.js";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(pkgRoot, "..", "..");

describe("@mehan-studio/schema — Generated JSON Schema Parity & Brand Contracts", () => {
  it("locks packages/schema/schemas/*.schema.json 1:1 to upstream Zod definitions", () => {
    const expected = buildGeneratedJsonSchemas();
    for (const [fileName, schemaObj] of Object.entries(expected)) {
      const targetPath = path.join(pkgRoot, "schemas", fileName);
      expect(existsSync(targetPath), `Missing generated schema ${fileName}`).toBe(true);
      const onDisk = JSON.parse(readFileSync(targetPath, "utf8")) as unknown;
      expect(onDisk).toEqual(schemaObj);
    }
  });

  it("validates live brand.config.json and starter-workspace channel-brand.json", () => {
    const brandRaw = JSON.parse(readFileSync(path.join(repoRoot, "brand.config.json"), "utf8"));
    const brand = BrandConfigSchema.parse(brandRaw);
    expect(brand.brandId).toBe("mehan-studio");
    expect(brand.cliBin).toBe("mstudio");

    const channelRaw = JSON.parse(
      readFileSync(path.join(repoRoot, "templates", "starter-workspace", "channel-brand.json"), "utf8"),
    );
    const channel = ChannelBrandSchema.parse(channelRaw);
    expect(channel.defaultStyleId).toBe("cinema-3d");
  });
});
