/**
 * Licence inventory (personal mode).
 *
 * Mehan Studio is the Owner's personal studio, so licences never block a build: this script lists
 * what the workspace and the shipped web app contain instead, so nothing reaches the site unseen.
 *
 *  - every installed package, grouped by licence family;
 *  - model weights and character rigs named in JSON registries and asset folders;
 *  - the third-party hosts the built web app (`dist-web/`) talks to at runtime.
 *
 * Usage: `pnpm check:licenses [--json]`. Exits 0 unless the scan itself fails.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type LicenseFamily = "permissive" | "weak-copyleft" | "copyleft" | "non-commercial" | "unknown";

export interface InventoryPackage {
  id: string;
  license: string;
  family: LicenseFamily;
}

export interface InventoryNote {
  target: string;
  note: string;
}

export interface LicenseInventory {
  checkedManifests: number;
  packages: InventoryPackage[];
  byFamily: Record<LicenseFamily, number>;
  assetNotes: InventoryNote[];
  runtimeHosts: string[];
  distWebScanned: boolean;
}

const PERMISSIVE = new Set([
  "MIT",
  "MIT-0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "ISC",
  "CC0-1.0",
  "CC-BY-3.0",
  "CC-BY-4.0",
  "OFL-1.1",
  "Unlicense",
  "BlueOak-1.0.0",
  "Python-2.0",
  "WTFPL",
  "Zlib",
]);

const NOTABLE_ASSET_IDS: Array<[RegExp, string]> = [
  [/phonon-40m/i, "non-commercial voice model (phonon-40m)"],
  [/\bomnivoice\b/i, "non-commercial voice model (OmniVoice)"],
  [/id_ID-news_tts/i, "non-commercial Indonesian voice (id_ID-news_tts)"],
  [/CC[- ]BY[- ]NC|PolyForm-Noncommercial/i, "non-commercial licence marker"],
];

const SCAN_SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".claude",
  "extras",
  "session-logs",
  "_vendor-ref",
  "references",
  "custom-library",
  ".cache",
  ".ops",
  "dist",
  "dist-web",
  "coverage",
  "test-results",
  "release",
]);

/** Sorts one SPDX expression into a licence family. An `OR` takes its most permissive arm. */
export function classifyLicense(raw: unknown): LicenseFamily {
  if (typeof raw !== "string" || raw.trim().length === 0) return "unknown";
  const cleaned = raw.trim().replace(/^\(+|\)+$/g, "").trim();
  if (cleaned === "UNLICENSED") return "permissive";
  const rank: LicenseFamily[] = ["permissive", "weak-copyleft", "copyleft", "non-commercial", "unknown"];
  if (/\s+OR\s+/i.test(cleaned) && !/\s+AND\s+/i.test(cleaned)) {
    const arms = cleaned.split(/\s+OR\s+/i).map((s) => classifyLicense(s.replace(/[()]/g, "")));
    return arms.sort((a, b) => rank.indexOf(a) - rank.indexOf(b))[0] ?? "unknown";
  }
  if (/\s+AND\s+/i.test(cleaned)) {
    const arms = cleaned.split(/\s+AND\s+/i).map((s) => classifyLicense(s.replace(/[()]/g, "")));
    return arms.sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0] ?? "unknown";
  }
  if (/CC[- ]BY[- ]NC|NonCommercial|PolyForm-Noncommercial/i.test(cleaned)) return "non-commercial";
  if (/\bLGPL\b|\bMPL\b|\bEPL\b|\bCDDL\b/i.test(cleaned)) return "weak-copyleft";
  if (/\bAGPL\b|\bGPL\b|\bSSPL\b|\bEUPL\b|\bSUL[- ]?1\.0\b/i.test(cleaned)) return "copyleft";
  return PERMISSIVE.has(cleaned) ? "permissive" : "unknown";
}

function packageLicense(pkg: { license?: unknown; licenses?: Array<{ type?: string }> }): string {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license && typeof pkg.license === "object" && "type" in pkg.license) {
    return String((pkg.license as { type?: unknown }).type ?? "");
  }
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) return pkg.licenses.map((l) => l.type ?? "").join(" OR ");
  return "";
}

function scanInstalledPackages(rootDir: string): InventoryPackage[] {
  const seen = new Map<string, InventoryPackage>();
  const inspect = (pkgJsonPath: string) => {
    if (!existsSync(pkgJsonPath)) return;
    try {
      const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8")) as {
        name?: string;
        version?: string;
        private?: boolean;
        license?: unknown;
        licenses?: Array<{ type?: string }>;
      };
      if (!pkg.name || pkg.name.startsWith("@mehan-studio/") || pkg.private) return;
      const id = `${pkg.name}@${pkg.version ?? "unknown"}`;
      if (seen.has(id)) return;
      const license = packageLicense(pkg);
      seen.set(id, { id, license: license || "MISSING", family: classifyLicense(license) });
    } catch {
      // Not a package manifest.
    }
  };
  const visitNodeModules = (nmDir: string) => {
    if (!existsSync(nmDir)) return;
    for (const entry of readdirSync(nmDir, { withFileTypes: true })) {
      if (entry.name === ".bin" || entry.name === ".pnpm") continue;
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      if (entry.name.startsWith("@")) {
        const scopeDir = path.join(nmDir, entry.name);
        if (!statSync(scopeDir).isDirectory()) continue;
        for (const scoped of readdirSync(scopeDir)) inspect(path.join(scopeDir, scoped, "package.json"));
      } else {
        inspect(path.join(nmDir, entry.name, "package.json"));
      }
    }
  };
  const pnpmDir = path.join(rootDir, "node_modules", ".pnpm");
  if (existsSync(pnpmDir)) {
    for (const store of readdirSync(pnpmDir, { withFileTypes: true })) {
      if (store.isDirectory()) visitNodeModules(path.join(pnpmDir, store.name, "node_modules"));
    }
  } else {
    visitNodeModules(path.join(rootDir, "node_modules"));
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function scanAssets(rootDir: string, dir: string, notes: InventoryNote[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SCAN_SKIP_DIRS.has(entry.name)) scanAssets(rootDir, full, notes);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.relative(rootDir, full).split(path.sep).join("/");
    const lower = entry.name.toLowerCase();
    if (lower.endsWith(".glb") || lower.endsWith(".gltf") || lower.endsWith(".fbx")) {
      const head = readFileSync(full).subarray(0, 262_144).toString("latin1");
      if (/mixamo|mixamorig/i.test(head)) notes.push({ target: rel, note: "Mixamo rig signature" });
      continue;
    }
    if (lower.endsWith(".json") && lower !== "package.json" && !lower.startsWith("tsconfig")) {
      const text = readFileSync(full, "utf8");
      for (const [rx, note] of NOTABLE_ASSET_IDS) if (rx.test(text)) notes.push({ target: rel, note });
    }
  }
}

/** Lists the https hosts named in the built web app's scripts and pages. */
export function scanRuntimeHosts(distDir: string): string[] {
  const hosts = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(m?js|html|css|json|webmanifest)$/i.test(entry.name)) continue;
      const text = readFileSync(full, "utf8");
      for (const m of text.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/"'`:?#\s]|\$\{)/gi)) {
        const host = m[1]!.toLowerCase();
        // .local hosts are parse bases for new URL(), never fetched.
        if (host === "www.w3.org" || host.endsWith("example.com") || host.endsWith(".local")) continue;
        hosts.add(host);
      }
    }
  };
  if (existsSync(distDir)) walk(distDir);
  return [...hosts].sort();
}

export function buildLicenseInventory(rootDir: string): LicenseInventory {
  let checkedManifests = 0;
  const manifests = [path.join(rootDir, "package.json")];
  for (const group of ["apps", "packages"]) {
    const groupDir = path.join(rootDir, group);
    if (!existsSync(groupDir)) continue;
    for (const e of readdirSync(groupDir, { withFileTypes: true })) {
      const p = path.join(groupDir, e.name, "package.json");
      if (e.isDirectory() && existsSync(p)) manifests.push(p);
    }
  }
  for (const m of manifests) if (existsSync(m)) checkedManifests += 1;

  const packages = scanInstalledPackages(rootDir);
  const byFamily: Record<LicenseFamily, number> = {
    permissive: 0,
    "weak-copyleft": 0,
    copyleft: 0,
    "non-commercial": 0,
    unknown: 0,
  };
  for (const p of packages) byFamily[p.family] += 1;

  const assetNotes: InventoryNote[] = [];
  scanAssets(rootDir, rootDir, assetNotes);

  const distDir = path.join(rootDir, "dist-web");
  return {
    checkedManifests,
    packages,
    byFamily,
    assetNotes,
    runtimeHosts: scanRuntimeHosts(distDir),
    distWebScanned: existsSync(distDir),
  };
}

const isDirectCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const inv = buildLicenseInventory(repoRoot);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(inv, null, 2));
  } else {
    const f = inv.byFamily;
    console.log(
      `[check:licenses] inventory: manifests=${inv.checkedManifests}, packages=${inv.packages.length} ` +
        `(permissive ${f.permissive}, weak-copyleft ${f["weak-copyleft"]}, copyleft ${f.copyleft}, ` +
        `non-commercial ${f["non-commercial"]}, unknown ${f.unknown})`,
    );
    for (const p of inv.packages.filter((x) => x.family !== "permissive")) console.log(`  - ${p.family}: ${p.id} (${p.license})`);
    for (const n of inv.assetNotes) console.log(`  - asset: ${n.target}: ${n.note}`);
    console.log(
      inv.distWebScanned
        ? `  runtime hosts in dist-web: ${inv.runtimeHosts.join(", ") || "none"}`
        : "  dist-web not built: run `pnpm build:web` to list runtime hosts",
    );
  }
}
