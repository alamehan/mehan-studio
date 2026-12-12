import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import { saveEntryToWorkspaceAssetBankSync } from "../asset-bank/LocalAssetBankFs.js";
import { compileExternalGlbBytesToBankRecord } from "./CustomAssetFoundry.js";

export interface ScultaBuildOptions {
  /**
   * Declarative `Sculta-Pipe` script (Z-up meters or `units("mm")`).
   */
  script: string;
  /**
   * Optional path to `sculta` native binary or `bin/sculta.mjs` WASM launcher.
   * Auto-discovers `SCULTA_CLI_PATH`, `extras/sculta-main/bin/sculta.mjs`, or `sculta` on PATH.
   */
  scultaCliPath?: string;
  /**
   * Optional output PNG path to keep the 4-view studio critique render (`2.8 ms`, zero GPU).
   */
  renderPreviewOutPath?: string;
  /**
   * Optional workspace directory to immediately pin the compiled `.glb` into `custom-library/asset-bank/`.
   */
  pinToWorkspaceDir?: string;
  assetId?: string;
  titleEn?: string;
  titleId?: string;
  category?: CatalogPropEntry["category"];
  tags?: string[];
  frontYawOffsetDeg?: number;
  sockets?: CatalogPropEntry["sockets"];
}

export interface ScultaBuildResult {
  ok: boolean;
  glbBytes?: Uint8Array;
  previewPngBytes?: Uint8Array;
  stdout: string;
  stderr: string;
  cliResolved: string;
  pinnedCatalogEntry?: CatalogPropEntry;
}

/**
 * Resolves an external `sculta` CLI command (kept strictly out-of-bundle for clean GPL-3.0 isolation!).
 */
/** The CLI of the `sculta-3d` package the studio installs (pure WASM, no native binary). */
function installedScultaCli(): string | undefined {
  // The package exports no package.json, so look in the node_modules folders Node would search.
  const dirs = createRequire(import.meta.url).resolve.paths("sculta-3d") ?? [];
  for (const dir of dirs) {
    const cli = path.join(dir, "sculta-3d", "bin", "sculta.mjs");
    if (existsSync(cli)) return cli;
  }
  return undefined;
}

export function resolveExternalScultaCli(explicitPath?: string): {
  command: string;
  prefixArgs: string[];
  display: string;
} | null {
  const candidates = [
    explicitPath,
    process.env.SCULTA_CLI_PATH,
    installedScultaCli(),
    path.resolve(process.cwd(), "extras", "sculta-main", "bin", "sculta.mjs"),
    path.resolve(process.cwd(), "..", "..", "extras", "sculta-main", "bin", "sculta.mjs"),
  ].filter((c): c is string => Boolean(c && c.trim().length > 0));

  for (const c of candidates) {
    if (existsSync(c)) {
      if (c.endsWith(".mjs") || c.endsWith(".js")) {
        return { command: process.execPath, prefixArgs: [c], display: c };
      }
      return { command: c, prefixArgs: [], display: c };
    }
  }

  const probe = spawnSync("sculta", ["--version"], { encoding: "utf8", timeout: 4000 });
  if (probe.status === 0) {
    return { command: "sculta", prefixArgs: [], display: "sculta (PATH)" };
  }
  return null;
}

/**
 * Invokes external `Sculta` (`~1.7 MB` pure-Rust / `~0.8 MB` WASM zero-GPU CAD sculptor) as an
 * isolated subprocess to compile a watertight (`WT=ok NM=0`) multi-part `.glb` hero prop or set piece,
 * capture a 4-view studio critique PNG, and optionally pin it into `custom-library/asset-bank/`.
 */
export function buildHeroAssetWithScultaSync(options: ScultaBuildOptions): ScultaBuildResult {
  const cli = resolveExternalScultaCli(options.scultaCliPath);
  if (!cli) {
    return {
      ok: false,
      stdout: "",
      stderr:
        "The Sculta compiler is missing: run `pnpm install` (it ships with the `sculta-3d` package), or set SCULTA_CLI_PATH.",
      cliResolved: "none",
    };
  }

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "mehan-sculta-"));
  const scriptPath = path.join(tmpDir, "model.sculta");
  const glbPath = path.join(tmpDir, "model.glb");
  const pngPath = options.renderPreviewOutPath || path.join(tmpDir, "preview.png");

  try {
    writeFileSync(scriptPath, options.script, "utf8");
    const args = [
      ...cli.prefixArgs,
      "eval",
      "--strict",
      "--critique",
      "--scene",
      "--out",
      glbPath,
      "--render",
      pngPath,
      scriptPath,
    ];
    const run = spawnSync(cli.command, args, {
      encoding: "utf8",
      timeout: 25_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    const stdout = run.stdout ?? "";
    const stderr = run.stderr ?? "";

    if (run.status !== 0 || !existsSync(glbPath)) {
      return {
        ok: false,
        stdout,
        stderr: stderr || `Sculta exited with status ${String(run.status)}`,
        cliResolved: cli.display,
      };
    }

    const glbBytes = new Uint8Array(readFileSync(glbPath));
    const previewPngBytes = existsSync(pngPath) ? new Uint8Array(readFileSync(pngPath)) : undefined;

    let pinnedCatalogEntry: CatalogPropEntry | undefined;
    if (options.pinToWorkspaceDir && options.assetId) {
      const compiled = compileExternalGlbBytesToBankRecord({
        glbBytes,
        id: options.assetId,
        titleEn: options.titleEn ?? options.assetId,
        titleId: options.titleId ?? options.titleEn ?? options.assetId,
        category: options.category ?? "artifact",
        tags: [...(options.tags ?? []), "sculta-foundry", "watertight"],
      });
      compiled.entry.catalogEntry.primaryRole = "paper";
      if (typeof options.frontYawOffsetDeg === "number") {
        compiled.entry.catalogEntry.frontYawOffsetDeg = options.frontYawOffsetDeg;
      }
      if (options.sockets && Object.keys(options.sockets).length > 0) {
        compiled.entry.catalogEntry.sockets = {
          ...compiled.entry.catalogEntry.sockets,
          ...options.sockets,
        };
      }
      saveEntryToWorkspaceAssetBankSync(options.pinToWorkspaceDir, compiled.entry, compiled.glbBytes);
      pinnedCatalogEntry = compiled.entry.catalogEntry;
    }

    return {
      ok: true,
      glbBytes,
      ...(previewPngBytes ? { previewPngBytes } : {}),
      stdout,
      stderr,
      cliResolved: cli.display,
      ...(pinnedCatalogEntry ? { pinnedCatalogEntry } : {}),
    };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}
