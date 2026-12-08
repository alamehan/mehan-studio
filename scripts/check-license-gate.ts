import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface LicenseViolation {
  kind: "package" | "lockfile" | "license" | "asset" | "model_weight";
  target: string;
  reason: string;
}

export interface LicenseAuditReport {
  ok: boolean;
  checkedManifests: number;
  checkedInstalledPackages: number;
  checkedAssets: number;
  violations: LicenseViolation[];
}

export const FORBIDDEN_PACKAGE_NAMES = new Set([
  "@theatre/studio",
  "echogarden",
  "@mediabunny/aac-encoder",
  "@ffmpeg/ffmpeg",
  "@ffmpeg/core",
  "ffmpeg-static",
  "fluent-ffmpeg",
  "remotion",
  "@remotion/cli",
  "@remotion/renderer",
  "twick",
  "openmontage",
  "openchatcut",
  "video-talkcraft",
  "seecut",
  "sherpa-onnx-node",
]);

export const APPROVED_PERMISSIVE_LICENSES = new Set([
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "MPL-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "ISC",
  "CC0-1.0",
  "CC-BY-4.0",
  "OFL-1.1",
  "Unlicense",
  "BlueOak-1.0.0",
  "Python-2.0",
  "WTFPL",
  "Zlib",
  "UNLICENSED", // Private workspace root/packages only
]);

const FORBIDDEN_LICENSE_PATTERNS = [
  /\bAGPL\b/i,
  /\bGPL\b/i,
  /\bLGPL\b/i,
  /CC[- ]BY[- ]NC/i,
  /NonCommercial/i,
  /PolyForm-Noncommercial/i,
  /\bSUL[- ]?1\.0\b/i,
  /\bSSPL\b/i,
  /\bEUPL\b/i,
];

const FORBIDDEN_WEIGHT_OR_ASSET_IDS = [
  /phonon-40m/i,
  /\bomnivoice\b/i,
  /id_ID-news_tts/i,
  /\bxbot\.glb\b/i,
  /\bybot\.glb\b/i,
];

/**
 * Evaluates an SPDX license string or expression.
 * Dual-licensed expressions such as "(MIT OR GPL-3.0)" pass under the permissive MIT arm,
 * whereas "(MIT AND GPL-3.0)", "LGPL-2.1", "AGPL-3.0", or "CC-BY-NC-4.0" fail closed.
 */
export function isLicenseExpressionPermissive(rawLicense: unknown, allowWorkspaceUnlicensed = false): boolean {
  if (typeof rawLicense !== "string" || rawLicense.trim().length === 0) {
    return false;
  }
  const cleaned = rawLicense.trim().replace(/^\(+|\)+$/g, "").trim();
  if (cleaned === "UNLICENSED") {
    return allowWorkspaceUnlicensed;
  }

  // Split top-level OR arms if no top-level AND forces a copyleft obligation
  if (/\s+OR\s+/i.test(cleaned) && !/\s+AND\s+/i.test(cleaned)) {
    const arms = cleaned.split(/\s+OR\s+/i).map((s) => s.replace(/[()]/g, "").trim());
    return arms.some((arm) => isLicenseExpressionPermissive(arm, false));
  }

  if (/\s+AND\s+/i.test(cleaned)) {
    const arms = cleaned.split(/\s+AND\s+/i).map((s) => s.replace(/[()]/g, "").trim());
    return arms.every((arm) => isLicenseExpressionPermissive(arm, false));
  }

  if (FORBIDDEN_LICENSE_PATTERNS.some((rx) => rx.test(cleaned))) {
    return false;
  }

  return APPROVED_PERMISSIVE_LICENSES.has(cleaned);
}

function collectManifestDependencies(pkgJson: Record<string, unknown>): string[] {
  const fields = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
  const names: string[] = [];
  for (const field of fields) {
    const record = pkgJson[field];
    if (record && typeof record === "object") {
      names.push(...Object.keys(record as Record<string, unknown>));
    }
  }
  return names;
}

function scanDirectoryForAssetsAndRegistries(
  rootDir: string,
  currentDir: string,
  violations: LicenseViolation[],
  counters: { assets: number },
): void {
  if (!existsSync(currentDir)) return;
  const skipDirs = new Set([
    "node_modules",
    ".git",
    "extras",
    "session-logs",
    "_vendor-ref",
    "references",
    ".cache",
    ".ops",
    "dist",
    "dist-web",
    "coverage",
    "sand3d-vault",
    "sand3d-packs",
  ]);

  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      scanDirectoryForAssetsAndRegistries(rootDir, path.join(currentDir, entry.name), violations, counters);
      continue;
    }
    if (!entry.isFile()) continue;

    const fullPath = path.join(currentDir, entry.name);
    const relPosix = path.relative(rootDir, fullPath).split(path.sep).join("/");
    const lowerName = entry.name.toLowerCase();

    if (lowerName === "xbot.glb" || lowerName === "ybot.glb") {
      counters.assets += 1;
      violations.push({
        kind: "asset",
        target: relPosix,
        reason: `Forbidden Adobe Mixamo character asset '${entry.name}' detected.`,
      });
      continue;
    }

    if (lowerName.endsWith(".glb") || lowerName.endsWith(".gltf") || lowerName.endsWith(".fbx")) {
      counters.assets += 1;
      const bytes = readFileSync(fullPath);
      const latinSample = bytes.subarray(0, Math.min(bytes.byteLength, 262_144)).toString("latin1");
      if (/mixamo|mixamorig/i.test(latinSample)) {
        violations.push({
          kind: "asset",
          target: relPosix,
          reason: "3D asset contains Mixamo rig/metadata signature ('mixamorig'/'Mixamo'), prohibited from SDK redistribution.",
        });
      }
      continue;
    }

    // Scan JSON registries (voice manifests, model cards, catalog indexes) excluding package.json/tsconfig
    if (
      lowerName.endsWith(".json") &&
      !lowerName.startsWith("tsconfig") &&
      lowerName !== "package.json" &&
      lowerName !== "ds-sync.lock.json" &&
      !relPosix.startsWith("packages/schema/schemas/")
    ) {
      const text = readFileSync(fullPath, "utf8");
      for (const rx of FORBIDDEN_WEIGHT_OR_ASSET_IDS) {
        if (rx.test(text)) {
          violations.push({
            kind: "model_weight",
            target: relPosix,
            reason: `Forbidden model weight or proprietary asset identifier (${rx.source}) in JSON manifest.`,
          });
        }
      }
      if (/CC[- ]BY[- ]NC|PolyForm-Noncommercial/i.test(text)) {
        violations.push({
          kind: "model_weight",
          target: relPosix,
          reason: "Non-commercial license marker (CC-BY-NC / PolyForm-Noncommercial) found in JSON registry.",
        });
      }
    }
  }
}

function scanInstalledPackages(rootDir: string, violations: LicenseViolation[]): number {
  let count = 0;
  const pnpmVirtualDir = path.join(rootDir, "node_modules", ".pnpm");
  const visitedPkgPaths = new Set<string>();

  const inspectPackageJsonPath = (pkgJsonPath: string) => {
    if (visitedPkgPaths.has(pkgJsonPath) || !existsSync(pkgJsonPath)) return;
    visitedPkgPaths.add(pkgJsonPath);
    try {
      const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8")) as {
        name?: string;
        version?: string;
        private?: boolean;
        license?: unknown;
        licenses?: Array<{ type?: string }>;
      };
      if (!pkg.name || pkg.name.startsWith("@mehan-studio/") || pkg.private) return;
      count += 1;
      const id = `${pkg.name}@${pkg.version ?? "unknown"}`;

      if (FORBIDDEN_PACKAGE_NAMES.has(pkg.name)) {
        violations.push({
          kind: "package",
          target: id,
          reason: `Blacklisted package '${pkg.name}' is installed.`,
        });
        return;
      }

      const effectiveLicense =
        typeof pkg.license === "string"
          ? pkg.license
          : pkg.license && typeof pkg.license === "object" && "type" in pkg.license
            ? String((pkg.license as { type?: unknown }).type ?? "")
            : Array.isArray(pkg.licenses) && pkg.licenses.length > 0
              ? pkg.licenses.map((l) => l.type ?? "").join(" OR ")
              : "";

      if (!isLicenseExpressionPermissive(effectiveLicense, false)) {
        violations.push({
          kind: "license",
          target: id,
          reason: `Disallowed or unverified package license '${effectiveLicense || "MISSING"}' on ${id}.`,
        });
      }
    } catch {
      // Ignore malformed non-package metadata files
    }
  };

  if (existsSync(pnpmVirtualDir)) {
    for (const storeEntry of readdirSync(pnpmVirtualDir, { withFileTypes: true })) {
      if (!storeEntry.isDirectory()) continue;
      const nmDir = path.join(pnpmVirtualDir, storeEntry.name, "node_modules");
      if (!existsSync(nmDir)) continue;
      for (const pkgEntry of readdirSync(nmDir, { withFileTypes: true })) {
        if (!pkgEntry.isDirectory() && !pkgEntry.isSymbolicLink()) continue;
        if (pkgEntry.name.startsWith("@")) {
          const scopeDir = path.join(nmDir, pkgEntry.name);
          if (!existsSync(scopeDir) || !statSync(scopeDir).isDirectory()) continue;
          for (const scopedPkg of readdirSync(scopeDir)) {
            inspectPackageJsonPath(path.join(scopeDir, scopedPkg, "package.json"));
          }
        } else {
          inspectPackageJsonPath(path.join(nmDir, pkgEntry.name, "package.json"));
        }
      }
    }
  } else {
    // Fallback flat node_modules scan (used in isolated unit-test fixtures)
    const flatNm = path.join(rootDir, "node_modules");
    if (existsSync(flatNm)) {
      for (const entry of readdirSync(flatNm, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith("@")) {
          const scopeDir = path.join(flatNm, entry.name);
          for (const scoped of readdirSync(scopeDir)) {
            inspectPackageJsonPath(path.join(scopeDir, scoped, "package.json"));
          }
        } else if (entry.name !== ".bin") {
          inspectPackageJsonPath(path.join(flatNm, entry.name, "package.json"));
        }
      }
    }
  }

  return count;
}

export function auditWorkspaceLicenses(rootDir: string): LicenseAuditReport {
  const violations: LicenseViolation[] = [];
  let checkedManifests = 0;

  const manifestPaths = [path.join(rootDir, "package.json")];
  const packagesDir = path.join(rootDir, "packages");
  if (existsSync(packagesDir)) {
    for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const subPkg = path.join(packagesDir, entry.name, "package.json");
        if (existsSync(subPkg)) manifestPaths.push(subPkg);
      }
    }
  }

  for (const manifestPath of manifestPaths) {
    if (!existsSync(manifestPath)) continue;
    checkedManifests += 1;
    const rel = path.relative(rootDir, manifestPath).split(path.sep).join("/");
    const pkgJson = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    const isPrivate = Boolean(pkgJson.private);

    if (pkgJson.license !== undefined && !isLicenseExpressionPermissive(pkgJson.license, isPrivate)) {
      violations.push({
        kind: "license",
        target: rel,
        reason: `Workspace manifest declares disallowed license '${String(pkgJson.license)}'.`,
      });
    }

    for (const depName of collectManifestDependencies(pkgJson)) {
      if (FORBIDDEN_PACKAGE_NAMES.has(depName)) {
        violations.push({
          kind: "package",
          target: `${rel} -> ${depName}`,
          reason: `Forbidden dependency '${depName}' declared in ${rel}.`,
        });
      }
    }
  }

  const lockfilePath = path.join(rootDir, "pnpm-lock.yaml");
  if (existsSync(lockfilePath)) {
    const lockText = readFileSync(lockfilePath, "utf8");
    for (const forbidden of FORBIDDEN_PACKAGE_NAMES) {
      const escaped = forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`(?:^|\\s|'|")${escaped}(?:@|'|"|:)`, "m");
      if (rx.test(lockText)) {
        violations.push({
          kind: "lockfile",
          target: `pnpm-lock.yaml -> ${forbidden}`,
          reason: `Forbidden package '${forbidden}' resolved inside pnpm-lock.yaml.`,
        });
      }
    }
  }

  const checkedInstalledPackages = scanInstalledPackages(rootDir, violations);
  const assetCounters = { assets: 0 };
  scanDirectoryForAssetsAndRegistries(rootDir, rootDir, violations, assetCounters);

  return {
    ok: violations.length === 0,
    checkedManifests,
    checkedInstalledPackages,
    checkedAssets: assetCounters.assets,
    violations,
  };
}

const isDirectCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const report = auditWorkspaceLicenses(repoRoot);
  if (!report.ok) {
    console.error(`[check:licenses] FAIL (${report.violations.length} violation(s)):`);
    for (const v of report.violations) {
      console.error(`  - [${v.kind}] ${v.target}: ${v.reason}`);
    }
    process.exit(1);
  }
  console.log(
    `[check:licenses] PASS (manifests=${report.checkedManifests}, installed=${report.checkedInstalledPackages}, assets=${report.checkedAssets}, violations=0)`,
  );
}
