import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { auditWorkspaceLicenses, isLicenseExpressionPermissive } from "../scripts/check-license-gate.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ms-license-gate-"));
  tempDirs.push(dir);
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "fixture-ws", private: true, license: "UNLICENSED", dependencies: {} }, null, 2),
    "utf8",
  );
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Strict Legal & License Firewall (Phase 0 Falsifiable Gate)", () => {
  it("passes cleanly with 0 violations on the live mehan-studio workspace", () => {
    const report = auditWorkspaceLicenses(repoRoot);
    expect(report.violations).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.checkedInstalledPackages).toBeGreaterThan(10);
  });

  it("evaluates SPDX OR/AND expressions accurately", () => {
    expect(isLicenseExpressionPermissive("MIT")).toBe(true);
    expect(isLicenseExpressionPermissive("MPL-2.0")).toBe(true);
    expect(isLicenseExpressionPermissive("(MIT OR GPL-3.0-only)")).toBe(true);
    expect(isLicenseExpressionPermissive("(MIT AND GPL-3.0-only)")).toBe(false);
    expect(isLicenseExpressionPermissive("AGPL-3.0-only")).toBe(false);
    expect(isLicenseExpressionPermissive("LGPL-2.1-or-later")).toBe(false);
    expect(isLicenseExpressionPermissive("CC-BY-NC-4.0")).toBe(false);
  });

  it("fails closed when injected with AGPL-3.0, GPL-3.0, or LGPL-2.1 packages", () => {
    for (const copyleftLicense of ["AGPL-3.0", "GPL-3.0-only", "LGPL-2.1"]) {
      const ws = createTempWorkspace();
      const pkgDir = path.join(ws, "node_modules", "copyleft-pkg");
      mkdirSync(pkgDir, { recursive: true });
      writeFileSync(
        path.join(pkgDir, "package.json"),
        JSON.stringify({ name: "copyleft-pkg", version: "1.0.0", license: copyleftLicense }),
        "utf8",
      );
      const report = auditWorkspaceLicenses(ws);
      expect(report.ok, `Expected ${copyleftLicense} to be rejected`).toBe(false);
      expect(report.violations.some((v) => v.kind === "license")).toBe(true);
    }
  });

  it("fails closed when @mediabunny/aac-encoder or @theatre/studio appears in manifest or lockfile", () => {
    const ws = createTempWorkspace();
    writeFileSync(
      path.join(ws, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\npackages:\n  '@mediabunny/aac-encoder@1.0.0':\n    resolution: {integrity: sha512-xyz}\n",
      "utf8",
    );
    const report = auditWorkspaceLicenses(ws);
    expect(report.ok).toBe(false);
    expect(report.violations.some((v) => v.kind === "lockfile" && v.target.includes("@mediabunny/aac-encoder"))).toBe(true);
  });

  it("fails closed when CC-BY-NC voice weights, phonon-40m, OmniVoice, id_ID-news_tts, or Xbot.glb appear in JSON registries", () => {
    const ws = createTempWorkspace();
    mkdirSync(path.join(ws, "packages", "pipeline"), { recursive: true });
    writeFileSync(
      path.join(ws, "packages", "pipeline", "voices.json"),
      JSON.stringify({ defaultModel: "gradium/phonon-40m-en", license: "CC-BY-NC-4.0" }),
      "utf8",
    );
    const report = auditWorkspaceLicenses(ws);
    expect(report.ok).toBe(false);
    expect(report.violations.some((v) => v.kind === "model_weight")).toBe(true);

    const ws2 = createTempWorkspace();
    mkdirSync(path.join(ws2, "packages", "assets-core"), { recursive: true });
    writeFileSync(
      path.join(ws2, "packages", "assets-core", "manifest.json"),
      JSON.stringify({ rigMesh: "Xbot.glb", voiceFallback: "id_ID-news_tts-medium" }),
      "utf8",
    );
    const reportJson = auditWorkspaceLicenses(ws2);
    expect(reportJson.ok).toBe(false);
    expect(reportJson.violations.length).toBeGreaterThanOrEqual(2);
  });

  it("fails closed when Xbot.glb or any Mixamo-rigged .glb mesh exists in workspace", () => {
    const ws = createTempWorkspace();
    const modelsDir = path.join(ws, "packages", "assets-core", "models");
    mkdirSync(modelsDir, { recursive: true });
    writeFileSync(path.join(modelsDir, "Xbot.glb"), Buffer.from("glTF-fake-binary"));

    const report1 = auditWorkspaceLicenses(ws);
    expect(report1.ok).toBe(false);
    expect(report1.violations.some((v) => v.kind === "asset" && v.target.endsWith("Xbot.glb"))).toBe(true);

    rmSync(path.join(modelsDir, "Xbot.glb"));
    writeFileSync(path.join(modelsDir, " sneaky-humanoid.glb"), Buffer.from("glTF{\"nodes\":[{\"name\":\"mixamorig:Hips\"}]}"));
    const report2 = auditWorkspaceLicenses(ws);
    expect(report2.ok).toBe(false);
    expect(report2.violations.some((v) => v.kind === "asset" && v.reason.includes("Mixamo"))).toBe(true);
  });
});
