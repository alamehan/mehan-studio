import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { t } from "../src/index.js";
import { verifyDsVendorLock } from "../../../scripts/sync-ds.js";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vendorDir = path.join(uiRoot, "vendor");
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("@mehan-studio/ui — Offline Design System Lock & Bilingual Helper", () => {
  it("verifies committed packages/ui/vendor lock completely offline with zero sibling repos mounted", () => {
    // Copy vendor/ into an isolated temp directory where ../mehan-design-system does NOT exist
    const isolatedDir = mkdtempSync(path.join(os.tmpdir(), "ms-ds-offline-"));
    tempDirs.push(isolatedDir);
    const isolatedVendor = path.join(isolatedDir, "vendor");
    cpSync(vendorDir, isolatedVendor, { recursive: true });

    const okResult = verifyDsVendorLock(isolatedVendor);
    expect(okResult.errors).toEqual([]);
    expect(okResult.ok).toBe(true);
    expect(okResult.bundleHash.length).toBe(64);

    // Tamper with design-system.css and confirm drift detection fails closed
    writeFileSync(path.join(isolatedVendor, "design-system.css"), "/* tampered */\n", "utf8");
    const driftedResult = verifyDsVendorLock(isolatedVendor);
    expect(driftedResult.ok).toBe(false);
    expect(driftedResult.errors.some((e) => e.includes("SHA-256 drift in design-system.css"))).toBe(true);
  });

  it("resolves EN and ID copy deterministically via t()", () => {
    expect(t("en", "Build my film", "Buat filmku")).toBe("Build my film");
    expect(t("id", "Build my film", "Buat filmku")).toBe("Buat filmku");
  });
});
