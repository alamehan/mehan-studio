import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractBundleTgz } from "./tgzArchive.js";

export interface CreateMehanStudioOptions {
  targetDir: string;
  /**
   * Local `.tgz` bundle path or `https://` URL to `mehan-studio-bundle-v<X.Y.Z>.tgz`.
   */
  bundlePath?: string;
  /**
   * Optional local starter-workspace directory fallback when executed inside the monorepo.
   */
  templateDir?: string;
}

export interface CreateMehanStudioResult {
  workspaceDir: string;
  installedVersion: string;
  bundleSha256: string | null;
  gitignoreInitialized: boolean;
  starterEpisodeSlug: string;
}

async function loadBundleBuffer(bundlePathOrUrl: string): Promise<Buffer> {
  if (/^https?:\/\//i.test(bundlePathOrUrl)) {
    const resp = await fetch(bundlePathOrUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch Mehan Studio bundle (${resp.status} ${resp.statusText})`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }
  return readFileSync(path.resolve(bundlePathOrUrl));
}

function seedStarterHistoryIfNeeded(workspaceDir: string): void {
  const starterEpDir = path.join(workspaceDir, "episodes", "lakeside-to-horizon");
  const scenePath = path.join(starterEpDir, "scene.json");
  const metaPath = path.join(starterEpDir, ".history", "meta.json");
  if (existsSync(scenePath) && !existsSync(metaPath)) {
    const histDir = path.join(starterEpDir, ".history");
    mkdirSync(histDir, { recursive: true });
    writeFileSync(path.join(histDir, "01.json"), readFileSync(scenePath, "utf8"), "utf8");
    writeFileSync(
      metaPath,
      `${JSON.stringify({ cursor: 1, count: 1 }, null, 2)}\n`,
      "utf8",
    );
  }
}

function installLocalBinShims(workspaceDir: string): void {
  const dotBinDir = path.join(workspaceDir, "node_modules", ".bin");
  mkdirSync(dotBinDir, { recursive: true });

  const posixShim = [
    "#!/bin/sh",
    'basedir=$(dirname "$(echo "$0" | sed -e \'s,\\\\,/,g\')")',
    'exec node "$basedir/../../.mehan-studio/bin/mstudio.mjs" "$@"',
    "",
  ].join("\n");

  const winCmdShim = [
    "@ECHO off",
    'node "%~dp0\\..\\..\\.mehan-studio\\bin\\mstudio.mjs" %*',
    "",
  ].join("\r\n");

  for (const binName of ["mstudio", "short"]) {
    const posixPath = path.join(dotBinDir, binName);
    const cmdPath = path.join(dotBinDir, `${binName}.cmd`);
    writeFileSync(posixPath, posixShim, "utf8");
    try {
      chmodSync(posixPath, 0o755);
    } catch {
      // Ignore chmod on Windows filesystems
    }
    writeFileSync(cmdPath, winCmdShim, "utf8");
  }
}

/**
 * Scaffolds a fresh Mehan Studio workspace from a commercial `.tgz` bundle (or local starter template),
 * unpacking prebuilt engine packages + standalone `bin/mstudio.mjs` into `.mehan-studio/`, installing
 * `node_modules/.bin/{mstudio,short}` shims, and renaming `_gitignore` -> `.gitignore`.
 */
export async function createMehanStudio(
  options: CreateMehanStudioOptions,
): Promise<CreateMehanStudioResult> {
  const absTarget = path.resolve(options.targetDir);
  mkdirSync(absTarget, { recursive: true });

  if (options.bundlePath) {
    const tgzBuf = await loadBundleBuffer(options.bundlePath);
    const bundleSha256 = createHash("sha256").update(tgzBuf).digest("hex");
    const entries = extractBundleTgz(tgzBuf);

    const manifestEntry = entries.find((e) => e.path === "bundle-manifest.json");
    const manifestJson = manifestEntry
      ? (JSON.parse(manifestEntry.data.toString("utf8")) as { version?: string })
      : {};
    const installedVersion = manifestJson.version ?? "0.1.0";
    const vendorDir = path.join(absTarget, ".mehan-studio");

    for (const entry of entries) {
      if (
        entry.path.startsWith("packages/") ||
        entry.path.startsWith("bin/") ||
        entry.path.startsWith("starter-workspace/") ||
        entry.path === "package.json" ||
        entry.path === "THIRD_PARTY_NOTICES.md" ||
        entry.path === "brand.config.json" ||
        entry.path === "bundle-manifest.json"
      ) {
        const dst = path.resolve(vendorDir, entry.path);
        if (!dst.startsWith(`${vendorDir}${path.sep}`)) {
          throw new Error(`Refusing tar-slip bundle path: ${entry.path}`);
        }
        mkdirSync(path.dirname(dst), { recursive: true });
        writeFileSync(dst, entry.data);
        if (entry.path.startsWith("bin/")) {
          try {
            chmodSync(dst, 0o755);
          } catch {
            // Ignore chmod on Windows
          }
        }
      }

      if (entry.path.startsWith("starter-workspace/")) {
        const rel = entry.path.slice("starter-workspace/".length);
        if (!rel) continue;
        const mappedRel = rel === "_gitignore" ? ".gitignore" : rel;
        const dst = path.resolve(absTarget, mappedRel);
        if (!dst.startsWith(`${absTarget}${path.sep}`)) {
          throw new Error(`Refusing tar-slip starter path: ${entry.path}`);
        }
        if (!existsSync(dst)) {
          mkdirSync(path.dirname(dst), { recursive: true });
          writeFileSync(dst, entry.data);
        }
      }
    }

    mkdirSync(vendorDir, { recursive: true });
    writeFileSync(
      path.join(vendorDir, "bundle-meta.json"),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          version: installedVersion,
          bundleSha256,
          installedAtIso: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    installLocalBinShims(absTarget);
    seedStarterHistoryIfNeeded(absTarget);

    return {
      workspaceDir: absTarget,
      installedVersion,
      bundleSha256,
      gitignoreInitialized: existsSync(path.join(absTarget, ".gitignore")),
      starterEpisodeSlug: "lakeside-to-horizon",
    };
  }

  const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const defaultTemplate = path.resolve(pkgRoot, "..", "..", "templates", "starter-workspace");
  const templateDir = options.templateDir ? path.resolve(options.templateDir) : defaultTemplate;
  if (!existsSync(templateDir)) {
    throw new Error(
      "No --bundle <path-or-url> supplied and local starter-workspace template was not found.",
    );
  }

  for (const entry of readdirSync(templateDir, { withFileTypes: true })) {
    const src = path.join(templateDir, entry.name);
    const dstName = entry.name === "_gitignore" ? ".gitignore" : entry.name;
    const dst = path.join(absTarget, dstName);
    cpSync(src, dst, { recursive: true, force: false });
  }

  seedStarterHistoryIfNeeded(absTarget);

  return {
    workspaceDir: absTarget,
    installedVersion: "0.1.0-local",
    bundleSha256: null,
    gitignoreInitialized: existsSync(path.join(absTarget, ".gitignore")),
    starterEpisodeSlug: "lakeside-to-horizon",
  };
}

export { type ExtractedTarEntry, extractBundleTgz } from "./tgzArchive.js";
