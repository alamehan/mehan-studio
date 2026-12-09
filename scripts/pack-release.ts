import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import {
  createTgzBuffer,
  listTgzEntries,
  type TarFileEntry,
} from "../packages/cli/dist/index.js";
import { auditWorkspaceLicenses } from "./check-license-gate.ts";

export interface PackReleaseOptions {
  repoRoot: string;
  versionOverride?: string;
  outputDir?: string;
}

export interface PackReleaseResult {
  bundlePath: string;
  sha256Path: string;
  bundleSha256: string;
  version: string;
  entryCount: number;
  byteSize: number;
}

const COMMERCIAL_ENGINE_PACKAGES = [
  "schema",
  "ui",
  "sdk-sandbox",
  "styles",
  "assets-core",
  "engine",
  "pipeline",
  "studio",
  "cli",
] as const;

function parseCatalogVersions(pnpmWorkspaceYaml: string): Map<string, string> {
  const catalog = new Map<string, string>();
  const lines = pnpmWorkspaceYaml.split(/\r?\n/);
  let inCatalog = false;
  for (const line of lines) {
    if (/^catalog:\s*$/.test(line)) {
      inCatalog = true;
      continue;
    }
    if (inCatalog) {
      if (/^\S/.test(line)) break;
      const m = /^\s*['"]?([^'":]+)['"]?\s*:\s*['"]?([^'"]+)['"]?\s*$/.exec(line);
      if (m) {
        catalog.set(m[1]!.trim(), m[2]!.trim());
      }
    }
  }
  return catalog;
}

function collectFilesRecursively(
  baseDir: string,
  archivePrefix: string,
  out: TarFileEntry[],
  filterFn?: (relPosix: string) => boolean,
): void {
  if (!existsSync(baseDir)) return;
  const walk = (dir: string) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(abs);
      } else if (item.isFile()) {
        const rel = path.relative(baseDir, abs).replace(/\\/g, "/");
        if (filterFn && !filterFn(rel)) continue;
        out.push({
          path: `${archivePrefix}/${rel}`.replace(/\/+/g, "/"),
          data: readFileSync(abs),
        });
      }
    }
  };
  walk(baseDir);
}

function sanitizeRuntimePackageJson(
  rawPkg: Record<string, unknown>,
  bundleVersion: string,
  catalog: ReadonlyMap<string, string>,
): Buffer {
  const depsRaw = (rawPkg.dependencies ?? {}) as Record<string, string>;
  const resolvedDeps: Record<string, string> = {};
  for (const [depName, spec] of Object.entries(depsRaw)) {
    if (spec.startsWith("workspace:")) {
      resolvedDeps[depName] = bundleVersion;
    } else if (spec === "catalog:") {
      resolvedDeps[depName] = catalog.get(depName) ?? "*";
    } else {
      resolvedDeps[depName] = spec;
    }
  }

  // Strip TypeScript declaration pointers, scripts, and devDependencies for source-free runtime distribution
  const cleanExports =
    rawPkg.exports && typeof rawPkg.exports === "object"
      ? Object.fromEntries(
          Object.entries(rawPkg.exports as Record<string, unknown>).map(([k, v]) => {
            if (v && typeof v === "object" && "default" in (v as Record<string, unknown>)) {
              return [k, (v as Record<string, unknown>).default];
            }
            return [k, v];
          }),
        )
      : undefined;

  const cleanManifest: Record<string, unknown> = {
    name: rawPkg.name,
    version: bundleVersion,
    private: true,
    type: rawPkg.type ?? "module",
    ...(rawPkg.bin ? { bin: rawPkg.bin } : {}),
    ...(rawPkg.main ? { main: rawPkg.main } : {}),
    ...(cleanExports ? { exports: cleanExports } : {}),
    dependencies: resolvedDeps,
  };

  return Buffer.from(`${JSON.stringify(cleanManifest, null, 2)}\n`, "utf8");
}

/**
 * Builds the source-free commercial distribution archive `release/mehan-studio-bundle-v<X.Y.Z>.tgz`:
 * - Enforces `auditWorkspaceLicenses(repoRoot)` (`0` violations)
 * - Includes compiled ESM `dist/*.js` + vendor CSS/fonts + JSON schemas + preview cards + `starter-workspace/`
 * - Strictly excludes ALL `src/` directories, ALL `*.ts` / `*.tsx` files (including `.d.ts`), and ALL `*.map` sourcemaps
 */
export function packReleaseBundle(options: PackReleaseOptions): PackReleaseResult {
  const repoRoot = path.resolve(options.repoRoot);
  const licenseAudit = auditWorkspaceLicenses(repoRoot);
  if (!licenseAudit.ok) {
    throw new Error(
      `Refusing to pack release: license gate reported ${licenseAudit.violations.length} violation(s).`,
    );
  }

  const rootPkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  };
  const version = options.versionOverride ?? rootPkg.version;
  const catalog = parseCatalogVersions(
    readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8"),
  );

  const entries: TarFileEntry[] = [];

  // 1. Top-level metadata, local runtime-bundle package.json (preserving node_modules/.bin across pnpm install) & attribution ledger
  entries.push({
    path: "package.json",
    data: Buffer.from(
      `${JSON.stringify(
        {
          name: "@mehan-studio/runtime-bundle",
          version,
          private: true,
          type: "module",
          license: "UNLICENSED",
          bin: {
            mstudio: "./bin/mstudio.mjs",
            short: "./bin/mstudio.mjs",
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    ),
  });
  entries.push({
    path: "bundle-manifest.json",
    data: Buffer.from(
      `${JSON.stringify(
        {
          schemaVersion: 1,
          brandId: "mehan-studio",
          version,
          packages: [...COMMERCIAL_ENGINE_PACKAGES],
        },
        null,
        2,
      )}\n`,
      "utf8",
    ),
  });
  entries.push({
    path: "brand.config.json",
    data: readFileSync(path.join(repoRoot, "brand.config.json")),
  });
  entries.push({
    path: "THIRD_PARTY_NOTICES.md",
    data: readFileSync(path.join(repoRoot, "THIRD_PARTY_NOTICES.md")),
  });

  // 2. Compiled runtime packages (`dist/` without `.ts`/`.tsx`/`.map`, plus required static runtime assets)
  const runtimeDistFilter = (relPosix: string): boolean => {
    if (relPosix.endsWith(".ts") || relPosix.endsWith(".tsx") || relPosix.endsWith(".map")) {
      return false;
    }
    return true;
  };

  for (const pkgDirName of COMMERCIAL_ENGINE_PACKAGES) {
    const pkgDir = path.join(repoRoot, "packages", pkgDirName);
    const distDir = path.join(pkgDir, "dist");
    if (!existsSync(distDir)) {
      throw new Error(
        `Missing compiled dist/ in packages/${pkgDirName}. Run 'pnpm build' before 'pnpm pack:release'.`,
      );
    }

    const rawPkg = JSON.parse(
      readFileSync(path.join(pkgDir, "package.json"), "utf8"),
    ) as Record<string, unknown>;
    entries.push({
      path: `packages/${pkgDirName}/package.json`,
      data: sanitizeRuntimePackageJson(rawPkg, version, catalog),
    });

    collectFilesRecursively(distDir, `packages/${pkgDirName}/dist`, entries, runtimeDistFilter);

    // Extra static runtime directories per package
    if (pkgDirName === "schema") {
      collectFilesRecursively(
        path.join(pkgDir, "schemas"),
        "packages/schema/schemas",
        entries,
        runtimeDistFilter,
      );
    } else if (pkgDirName === "ui") {
      collectFilesRecursively(
        path.join(pkgDir, "vendor"),
        "packages/ui/vendor",
        entries,
        runtimeDistFilter,
      );
    } else if (pkgDirName === "styles") {
      collectFilesRecursively(
        path.join(pkgDir, "previews"),
        "packages/styles/previews",
        entries,
        runtimeDistFilter,
      );
    } else if (pkgDirName === "assets-core") {
      const catPath = path.join(pkgDir, "catalog-index.json");
      if (existsSync(catPath)) {
        entries.push({
          path: "packages/assets-core/catalog-index.json",
          data: readFileSync(catPath),
        });
      }
      collectFilesRecursively(
        path.join(pkgDir, "showcase-audio"),
        "packages/assets-core/showcase-audio",
        entries,
        runtimeDistFilter,
      );
      collectFilesRecursively(
        path.join(pkgDir, "glb"),
        "packages/assets-core/glb",
        entries,
        runtimeDistFilter,
      );
    }
  }

  // 3. Self-contained standalone CLI + Studio + MCP executable (`bin/mstudio.mjs`)
  // Bundles all @mehan-studio/* packages + pure-JS runtime deps (`zod`, `three`, `mediabunny`)
  // so standalone buyer workspaces execute `npx mstudio dev/lint/catalog/align/upgrade/mcp`
  // immediately with zero npm registry downloads required.
  const cliBinEntry = path.join(repoRoot, "packages", "cli", "dist", "bin.js");
  const bundledBin = esbuild.buildSync({
    entryPoints: [cliBinEntry],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    sourcemap: false,
    minifySyntax: true,
    external: [
      "playwright",
      "esbuild",
      "jolt-physics",
      "jolt-physics/*",
      "onnxruntime-web",
      "onnxruntime-web/*",
    ],
    write: false,
  });
  const rawBinText = bundledBin.outputFiles[0]!.text.replace(/^#!.*\r?\n/, "");
  const standaloneMjs = [
    "#!/usr/bin/env node",
    'import { createRequire as __msCreateRequire } from "node:module";',
    'import { dirname as __msDirname } from "node:path";',
    'import { fileURLToPath as __msFileUrlToPath } from "node:url";',
    "const require = __msCreateRequire(import.meta.url);",
    "const __filename = __msFileUrlToPath(import.meta.url);",
    "const __dirname = __msDirname(__filename);",
    rawBinText,
  ].join("\n");
  entries.push({
    path: "bin/mstudio.mjs",
    data: Buffer.from(standaloneMjs, "utf8"),
    mode: 0o755,
  });

  // 3b. Self-contained prebuilt browser WebGL/WebCodecs stage harness (`bin/browser-harness.js`)
  // Eliminates all @mehan-studio/*, three, postprocessing, three-bvh-csg, ez-tree & mediabunny
  // node_modules resolution requirements when buyers run headless `render`, `contact-sheet`, or `preview-styles`.
  const engineRequire = createRequire(path.join(repoRoot, "packages", "engine", "package.json"));
  const threeVirtualNm = path.dirname(path.dirname(path.dirname(engineRequire.resolve("three"))));
  const sdkSandboxDist = path.join(repoRoot, "packages", "sdk-sandbox", "dist", "index.js");

  const browserHarnessBuild = esbuild.buildSync({
    stdin: {
      contents: [
        'import * as Engine from "@mehan-studio/engine";',
        'import * as Styles from "@mehan-studio/styles";',
        'import * as Schema from "@mehan-studio/schema";',
        'import * as SdkSandbox from "@mehan-studio/sdk-sandbox";',
        'import * as THREE from "three";',
        'import * as MB from "mediabunny";',
        "globalThis.__MS_HARNESS = {",
        "  Engine,",
        "  Styles,",
        "  Schema,",
        "  SdkSandbox,",
        "  THREE,",
        "  MB,",
        "  customProps: new Map(),",
        "  customBeats: new Map(),",
        "};",
        "globalThis.__MS_PREVIEW = { Engine, Styles, Schema };",
      ].join("\n"),
      resolveDir: path.join(repoRoot, "packages", "cli"),
      loader: "ts",
    },
    nodePaths: [
      threeVirtualNm,
      path.join(repoRoot, "packages", "engine", "node_modules"),
      path.join(repoRoot, "node_modules"),
    ],
    alias: {
      "@mehan-studio/sdk-sandbox": sdkSandboxDist,
    },
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "es2022",
    sourcemap: false,
    minifySyntax: true,
    write: false,
  });
  entries.push({
    path: "bin/browser-harness.js",
    data: Buffer.from(browserHarnessBuild.outputFiles[0]!.text, "utf8"),
  });

  // 4. Buyer starter-workspace template (excluding transient runtime caches, `.history/`, and any `.ts` files)
  collectFilesRecursively(
    path.join(repoRoot, "templates", "starter-workspace"),
    "starter-workspace",
    entries,
    (rel) =>
      !rel.includes(".history/") &&
      !rel.includes(".cache/") &&
      !rel.includes("publish-pack/") &&
      !rel.includes("models-cache/") &&
      !rel.includes("custom-library/sand3d/") &&
      !rel.includes("custom-library/sand3d-vault/") &&
      !rel.includes("custom-library/sand3d-packs/") &&
      !rel.includes("custom-library/asset-bank/") &&
      !rel.includes("custom-library/motion-bank/") &&
      !rel.endsWith(".active-context.json") &&
      !rel.endsWith(".studio-job-queue.json") &&
      !rel.endsWith(".part.mp4") &&
      !rel.endsWith(".part.webm") &&
      !rel.endsWith(".onnx") &&
      !rel.endsWith(".safetensors") &&
      !rel.endsWith(".ts") &&
      !rel.endsWith(".tsx") &&
      !rel.endsWith(".map"),
  );

  // 4. Hard self-audit before emitting `.tgz`: assert 0 src/, 0 *.ts/*.tsx, 0 *.map, 0 runtime caches / private vaults
  const tgzBuf = createTgzBuffer(entries);
  const archivedPaths = listTgzEntries(tgzBuf);
  const forbiddenLeaks = archivedPaths.filter(
    (p) =>
      /(^|\/)src\//.test(p) ||
      /\.tsx?$/i.test(p) ||
      /\.map$/i.test(p) ||
      /\.(s3dpack|s3didx|s3dsrc|s3dthumb|whl|onnx|safetensors)$/i.test(p) ||
      /\.part\.(mp4|webm)$/i.test(p) ||
      /\.(active-context|studio-job-queue)\.json$/i.test(p) ||
      /(^|\/)(\.cache|publish-pack|models-cache)\//i.test(p) ||
      /custom-library\/(sand3d|sand3d-vault|sand3d-packs|asset-bank|motion-bank)\//i.test(p) ||
      /extras|session-logs|_vendor-ref|references|sand3d-vault|sand3d-packs/i.test(p),
  );
  if (forbiddenLeaks.length > 0) {
    throw new Error(
      `Release hygiene violation: forbidden source/map/vault files detected in tarball: ${forbiddenLeaks.join(", ")}`,
    );
  }

  const outDir = options.outputDir
    ? path.resolve(options.outputDir)
    : path.join(repoRoot, "release");
  mkdirSync(outDir, { recursive: true });

  const fileName = `mehan-studio-bundle-v${version}.tgz`;
  const bundlePath = path.join(outDir, fileName);
  writeFileSync(bundlePath, tgzBuf);

  const bundleSha256 = createHash("sha256").update(tgzBuf).digest("hex");
  const sha256Path = `${bundlePath}.sha256`;
  writeFileSync(sha256Path, `${bundleSha256}  ${fileName}\n`, "utf8");

  return {
    bundlePath,
    sha256Path,
    bundleSha256,
    version,
    entryCount: archivedPaths.length,
    byteSize: statSync(bundlePath).size,
  };
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const res = packReleaseBundle({ repoRoot });
  console.log(
    `[pack:release] PASS -> ${path.relative(repoRoot, res.bundlePath)} (${res.entryCount} files, ${(res.byteSize / 1024).toFixed(1)} KB, sha256=${res.bundleSha256.slice(0, 12)})`,
  );
}
