import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildLicenseInventory, classifyLicense, scanRuntimeHosts } from "../scripts/license-inventory.js";

const tmpDirs: string[] = [];
function fixture(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mstudio-lic-"));
  tmpDirs.push(dir);
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "root", private: true }));
  return dir;
}
function addPackage(root: string, name: string, license: string): void {
  const dir = path.join(root, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0", license }));
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("licence inventory (personal mode: reports, never blocks)", () => {
  it("sorts SPDX expressions into families", () => {
    expect(classifyLicense("MIT")).toBe("permissive");
    expect(classifyLicense("(MIT OR GPL-3.0-only)")).toBe("permissive");
    expect(classifyLicense("(MIT AND GPL-3.0-only)")).toBe("copyleft");
    expect(classifyLicense("MPL-2.0")).toBe("weak-copyleft");
    expect(classifyLicense("LGPL-2.1-or-later")).toBe("weak-copyleft");
    expect(classifyLicense("AGPL-3.0-only")).toBe("copyleft");
    expect(classifyLicense("CC-BY-NC-4.0")).toBe("non-commercial");
    expect(classifyLicense("")).toBe("unknown");
  });

  it("lists copyleft and non-commercial packages instead of failing", () => {
    const root = fixture();
    addPackage(root, "ok-lib", "MIT");
    addPackage(root, "gpl-lib", "GPL-3.0-only");
    addPackage(root, "nc-voice", "CC-BY-NC-4.0");
    const inv = buildLicenseInventory(root);
    expect(inv.byFamily.permissive).toBe(1);
    expect(inv.byFamily.copyleft).toBe(1);
    expect(inv.byFamily["non-commercial"]).toBe(1);
    expect(inv.packages.map((p) => p.id)).toContain("gpl-lib@1.0.0");
  });

  it("notes non-commercial voice models named in registries", () => {
    const root = fixture();
    mkdirSync(path.join(root, "voices"));
    writeFileSync(path.join(root, "voices", "manifest.json"), JSON.stringify({ model: "id_ID-news_tts-medium" }));
    const inv = buildLicenseInventory(root);
    expect(inv.assetNotes.some((n) => n.target === "voices/manifest.json")).toBe(true);
  });

  it("lists the third-party hosts the built web app talks to", () => {
    const root = fixture();
    const dist = path.join(root, "dist-web", "assets");
    mkdirSync(dist, { recursive: true });
    writeFileSync(
      path.join(dist, "app.js"),
      'fetch("https://huggingface.co/x/resolve/main/model.onnx");const u=`https://cdn.jsdelivr.net/npm/a@1/`;const s="http://www.w3.org/2000/svg";new URL(p,"https://static.app.local");',
    );
    expect(scanRuntimeHosts(path.join(root, "dist-web"))).toEqual(["cdn.jsdelivr.net", "huggingface.co"]);
    expect(buildLicenseInventory(root).distWebScanned).toBe(true);
  });

  it("runs on the live workspace", () => {
    const inv = buildLicenseInventory(path.resolve(__dirname, ".."));
    expect(inv.packages.length).toBeGreaterThan(10);
    expect(inv.checkedManifests).toBeGreaterThan(5);
  });
});
