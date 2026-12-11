import { createHash, randomUUID } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { queryCatalog, registerCustomCatalogProps } from "@mehan-studio/assets-core";
import {
  bakeJoltPhysicsSpec,
  getSand3dPackVaultStatsSync,
  loadWorkspaceAssetBankSync,
  resolveSceneReferencedSand3dPackEntriesSync,
  runAstGate,
  runMathSafeZoneLinter,
  runRetentionGate,
  searchSand3dPackVaultSync,
} from "@mehan-studio/pipeline";
import {
  patchSceneDocument,
  PhysicsBakeSpecV1Schema,
  type ScenePatchOperation,
} from "@mehan-studio/schema";
import { startStudioServer } from "@mehan-studio/studio";
import {
  ensureEpisodeAudioAndAlignment,
  launchBestWebCodecsBrowser,
  type RenderEpisodeOptions,
  type RenderEpisodeResult,
  renderEpisodeContactSheet,
  renderEpisodeToPublishPack,
  renderStylePackPreviews,
} from "../render/WebCodecsRunner.js";
import {
  scoreEpisodeQuality,
  type VisualAudioScoreReport,
} from "../qa/VisualAudioScoreGate.js";
import {
  loadEpisodeScene,
  loadEpisodeWordMapIfPresent,
  resolveEpisodeDir,
  saveEpisodeSceneWithHistory,
  scaffoldBuyerWorkspace,
} from "../workspace/episodeFs.js";
import { extractTgzBuffer } from "../workspace/tgzArchive.js";

const hereDir = path.dirname(fileURLToPath(import.meta.url));
const cliPkgRoot = existsSync(path.join(hereDir, "..", "packages", "cli", "package.json"))
  ? path.resolve(hereDir, "..", "packages", "cli")
  : path.resolve(hereDir, "..", "..");
const defaultMonorepoRoot = path.resolve(cliPkgRoot, "..", "..");

export function resolveStarterTemplateDir(workspaceDir?: string): string {
  const candidates = [
    ...(workspaceDir ? [path.resolve(workspaceDir, ".mehan-studio", "starter-workspace")] : []),
    path.resolve(hereDir, "..", "starter-workspace"),
    path.join(defaultMonorepoRoot, "starter-workspace"),
    path.join(defaultMonorepoRoot, "templates", "starter-workspace"),
  ];
  for (const cand of candidates) {
    if (existsSync(cand)) return cand;
  }
  throw new Error("Starter workspace template directory not found.");
}

export function runInitCommand(targetDir: string): {
  workspaceDir: string;
  createdStarterEpisode: string;
} {
  const absTarget = path.resolve(targetDir);
  scaffoldBuyerWorkspace(resolveStarterTemplateDir(absTarget), absTarget);

  const starterSlug = "alamehan-sand-locomotive";
  const starterEpDir = path.join(absTarget, "episodes", starterSlug);
  const scenePath = path.join(starterEpDir, "scene.json");
  const metaPath = path.join(starterEpDir, ".history", "meta.json");
  if (existsSync(scenePath) && !existsSync(metaPath)) {
    const historyDir = path.join(starterEpDir, ".history");
    mkdirSync(historyDir, { recursive: true });
    writeFileSync(path.join(historyDir, "01.json"), readFileSync(scenePath, "utf8"), "utf8");
    writeFileSync(
      metaPath,
      `${JSON.stringify({ cursor: 1, count: 1 }, null, 2)}\n`,
      "utf8",
    );
  }

  return { workspaceDir: absTarget, createdStarterEpisode: starterSlug };
}

export async function runDoctorCommand(): Promise<{
  ok: boolean;
  nodeVersion: string;
  browserChannel: string;
  gpuRenderer: string;
  isSwiftShaderSoftwareFallback: boolean;
  aacSupported: boolean;
  opusSupported: boolean;
  antigravityConnected: boolean;
}> {
  const launched = await launchBestWebCodecsBrowser();
  try {
    const page = await launched.browser.newPage();
    const probe = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2");
      let gpuRenderer = "unavailable";
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        gpuRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      }
      const aac =
        typeof AudioEncoder !== "undefined"
          ? await AudioEncoder.isConfigSupported({
              codec: "mp4a.40.2",
              sampleRate: 48000,
              numberOfChannels: 2,
              bitrate: 128000,
            }).catch(() => ({ supported: false }))
          : { supported: false };
      const opus =
        typeof AudioEncoder !== "undefined"
          ? await AudioEncoder.isConfigSupported({
              codec: "opus",
              sampleRate: 48000,
              numberOfChannels: 2,
              bitrate: 128000,
            }).catch(() => ({ supported: false }))
          : { supported: false };

      return {
        gpuRenderer: String(gpuRenderer),
        aacSupported: Boolean(aac.supported),
        opusSupported: Boolean(opus.supported),
      };
    });

    const isSwiftShader = /swiftshader|llvmpipe/i.test(probe.gpuRenderer);
    return {
      ok: (probe.aacSupported || probe.opusSupported) && !isSwiftShader,
      nodeVersion: process.version,
      browserChannel: launched.channelUsed,
      gpuRenderer: probe.gpuRenderer,
      isSwiftShaderSoftwareFallback: isSwiftShader,
      aacSupported: probe.aacSupported,
      opusSupported: probe.opusSupported,
      antigravityConnected: Boolean(process.env.ANTIGRAVITY_LS_ADDRESS),
    };
  } finally {
    await launched.browser.close();
  }
}

export function runCatalogCommand(query = "", workspaceDir?: string) {
  if (workspaceDir) {
    const localBank = loadWorkspaceAssetBankSync(workspaceDir);
    const shardMatches = searchSand3dPackVaultSync(workspaceDir, { query, limit: 60 }).items;
    registerCustomCatalogProps([
      ...localBank.manifest.entries.map((e) => e.catalogEntry),
      ...shardMatches,
    ]);
    return {
      ...queryCatalog(query),
      sand3dPackStats: getSand3dPackVaultStatsSync(workspaceDir),
    };
  }
  return queryCatalog(query);
}

export function runListEpisodesCommand(workspaceDir: string) {
  const absWs = path.resolve(workspaceDir);
  const episodesRoot = path.join(absWs, "episodes");
  const slugs = existsSync(episodesRoot)
    ? readdirSync(episodesRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(path.join(episodesRoot, d.name, "scene.json")))
        .map((d) => d.name)
        .sort((a, b) => a.localeCompare(b))
    : [];

  return {
    workspaceDir: absWs,
    episodes: slugs.map((slug) => {
      const epDir = path.join(episodesRoot, slug);
      const activeContextPath = path.join(epDir, ".active-context.json");
      const selectionPath = path.join(epDir, "selection.json");
      return {
        slug,
        hasWordMap: existsSync(path.join(epDir, "word-map.json")),
        hasActiveContext: existsSync(activeContextPath),
        hasSelectionNotes: existsSync(selectionPath),
      };
    }),
  };
}

export function runReadWordDigestCommand(workspaceDir: string, slug: string) {
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const digestPath = path.join(epDir, "word-digest.txt");
  if (!existsSync(digestPath)) {
    const scene = loadEpisodeScene(epDir);
    ensureEpisodeAudioAndAlignment(epDir, scene);
  }
  return {
    episodeSlug: slug,
    wordDigest: readFileSync(digestPath, "utf8"),
  };
}

export function runAlignCommand(workspaceDir: string, slug: string) {
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const scene = loadEpisodeScene(epDir);
  const out = ensureEpisodeAudioAndAlignment(epDir, scene, { forceRealign: true });
  return {
    episodeSlug: slug,
    totalDurationSec: out.wordMap.totalDurationSec,
    beatCount: out.wordMap.beats.length,
    wordDigestPath: path.join(epDir, "word-digest.txt"),
    masterWavPath: out.masterWavPath,
  };
}

export async function runBakeCommand(workspaceDir: string, slug: string) {
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const specPath = path.join(epDir, "physics-spec.json");
  if (!existsSync(specPath)) {
    throw new Error(`Missing physics-spec.json in episodes/${slug}/`);
  }
  const spec = PhysicsBakeSpecV1Schema.parse(JSON.parse(readFileSync(specPath, "utf8")));
  const mstkBytes = await bakeJoltPhysicsSpec(spec);

  const takesDir = path.join(epDir, "takes");
  mkdirSync(takesDir, { recursive: true });
  const outBinPath = path.join(takesDir, `${spec.trackId}.f32.bin`);
  writeFileSync(outBinPath, mstkBytes);

  return {
    trackId: spec.trackId,
    binPath: `takes/${spec.trackId}.f32.bin`,
    byteLength: mstkBytes.byteLength,
  };
}

export function runPatchSceneCommand(options: {
  workspaceDir: string;
  slug: string;
  operations: readonly ScenePatchOperation[];
  baseSha256?: string;
  unlock?: boolean;
}) {
  const epDir = resolveEpisodeDir(options.workspaceDir, options.slug);
  const current = loadEpisodeScene(epDir);
  const patched = patchSceneDocument(current, options.operations, {
    baseSha256: options.baseSha256,
    unlock: options.unlock,
  });
  saveEpisodeSceneWithHistory(epDir, patched.document);
  return {
    episodeSlug: options.slug,
    previousSha256: patched.previousSha256,
    nextSha256: patched.nextSha256,
    userLockedPaths: patched.document.userLockedPaths,
  };
}

export interface UnifiedLintReport {
  ok: boolean;
  totalElapsedMs: number;
  spatial: ReturnType<typeof runMathSafeZoneLinter>;
  retention: ReturnType<typeof runRetentionGate>;
  astModulesChecked: number;
  astFailures: Array<{ modulePath: string; diagnostics: ReturnType<typeof runAstGate>["diagnostics"] }>;
}

function collectTsFilesInDir(dirPath: string): string[] {
  if (!existsSync(dirPath)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      found.push(...collectTsFilesInDir(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      found.push(full);
    }
  }
  return found;
}

export function runLintCommand(workspaceDir: string, slug: string): UnifiedLintReport {
  const t0 = performance.now();
  const localBank = loadWorkspaceAssetBankSync(workspaceDir);
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const scene = loadEpisodeScene(epDir);
  registerCustomCatalogProps([
    ...localBank.manifest.entries.map((e) => e.catalogEntry),
    ...resolveSceneReferencedSand3dPackEntriesSync(workspaceDir, scene),
  ]);
  const wordMap = loadEpisodeWordMapIfPresent(epDir);

  const spatial = runMathSafeZoneLinter(scene, wordMap);
  const retention = runRetentionGate(scene, wordMap);

  const tsCandidates = [
    ...collectTsFilesInDir(path.join(epDir, "beats")),
    ...collectTsFilesInDir(path.join(epDir, "props")),
    ...collectTsFilesInDir(path.join(workspaceDir, "custom-library", "props")),
    ...collectTsFilesInDir(path.join(workspaceDir, "custom-library", "styles")),
  ];

  const astFailures: UnifiedLintReport["astFailures"] = [];
  for (const tsFile of tsCandidates) {
    const relPosix = path.relative(workspaceDir, tsFile).split(path.sep).join("/");
    const res = runAstGate(readFileSync(tsFile, "utf8"), relPosix);
    if (!res.ok) {
      astFailures.push({ modulePath: relPosix, diagnostics: res.diagnostics });
    }
  }

  return {
    ok: spatial.ok && retention.ok && astFailures.length === 0,
    totalElapsedMs: Number((performance.now() - t0).toFixed(2)),
    spatial,
    retention,
    astModulesChecked: tsCandidates.length,
    astFailures,
  };
}

export async function runContactSheetCommand(workspaceDir: string, slug: string) {
  resolveEpisodeDir(workspaceDir, slug);
  return renderEpisodeContactSheet({ workspaceDir, episodeSlug: slug });
}

export async function runPreviewStylesCommand(outputDir?: string) {
  const bundledPreviews = path.resolve(hereDir, "..", "packages", "styles", "previews");
  const target =
    outputDir ??
    (existsSync(bundledPreviews)
      ? bundledPreviews
      : path.join(defaultMonorepoRoot, "packages", "styles", "previews"));
  const files = await renderStylePackPreviews(target);
  return { count: files.length, files };
}

export async function runRenderCommand(
  workspaceDir: string,
  slug: string,
  options: Pick<RenderEpisodeOptions, "subframes" | "quality" | "signal"> = {},
): Promise<RenderEpisodeResult> {
  resolveEpisodeDir(workspaceDir, slug);
  return renderEpisodeToPublishPack({ workspaceDir, episodeSlug: slug, ...options });
}

export async function runScoreCommand(
  workspaceDir: string,
  slug: string,
  sampleFps?: number,
): Promise<VisualAudioScoreReport> {
  resolveEpisodeDir(workspaceDir, slug);
  return scoreEpisodeQuality({ workspaceDir, episodeSlug: slug, sampleFps });
}

export function runPollStudioJobsCommand(
  workspaceDir: string,
  options?: { claim?: boolean; completeJobId?: string },
) {
  const queuePath = path.join(path.resolve(workspaceDir), ".studio-job-queue.json");
  if (!existsSync(queuePath)) {
    return { pendingCount: 0, claimedJob: null, jobs: [] };
  }
  const parsed = JSON.parse(readFileSync(queuePath, "utf8")) as {
    schemaVersion?: number;
    jobs?: Array<Record<string, unknown>>;
  };
  const jobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
  let mutated = false;

  if (options?.completeJobId) {
    for (const job of jobs) {
      if (job.id === options.completeJobId && job.status !== "completed") {
        job.status = "completed";
        job.updatedAtIso = new Date().toISOString();
        mutated = true;
      }
    }
  }

  let claimedJob: Record<string, unknown> | null = null;
  if (options?.claim) {
    const next = jobs.find((j) => j.status === "queued");
    if (next) {
      next.status = "claimed";
      next.updatedAtIso = new Date().toISOString();
      claimedJob = next;
      mutated = true;
    }
  }

  if (mutated) {
    const tmpPath = `${queuePath}.${randomUUID().slice(0, 8)}.tmp`;
    writeFileSync(
      tmpPath,
      `${JSON.stringify({ schemaVersion: 1, jobs }, null, 2)}\n`,
      "utf8",
    );
    renameSync(tmpPath, queuePath);
  }

  const pending = jobs.filter((j) => j.status === "queued");
  return {
    pendingCount: pending.length,
    claimedJob,
    jobs: pending,
  };
}

export interface UpgradeCommandOptions {
  templateDir?: string;
  bundlePath?: string;
}

async function loadUpgradeBundleBuffer(bundlePathOrUrl: string): Promise<Buffer> {
  if (/^https?:\/\//i.test(bundlePathOrUrl)) {
    const resp = await fetch(bundlePathOrUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch Mehan Studio upgrade bundle (${resp.status} ${resp.statusText})`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }
  return readFileSync(path.resolve(bundlePathOrUrl));
}

/**
 * Updates `.mehan-studio/packages/` + `.mehan-studio/bin/` (when `--bundle <tgz-or-url>` is supplied)
 * plus `.agents/`, root `AGENTS.md`, `episodes/AGENTS.md`, and `mcp_config.json` inside a buyer workspace
 * while guaranteeing `0` modified bytes inside `episodes/<slug>/**`, `custom-library/**`, and `channel-brand.json`.
 */
export async function runUpgradeCommand(
  workspaceDir: string,
  optionsOrTemplateDir?: string | UpgradeCommandOptions,
) {
  const absWs = path.resolve(workspaceDir);
  const opts: UpgradeCommandOptions =
    typeof optionsOrTemplateDir === "string"
      ? { templateDir: optionsOrTemplateDir }
      : (optionsOrTemplateDir ?? {});

  const refreshTargets = [
    "AGENTS.md",
    "mcp_config.json",
    path.join("episodes", "AGENTS.md"),
    ".agents",
  ];

  if (opts.bundlePath) {
    const tgzBuf = await loadUpgradeBundleBuffer(opts.bundlePath);
    const bundleSha256 = createHash("sha256").update(tgzBuf).digest("hex");
    const entries = extractTgzBuffer(tgzBuf);

    const manifestEntry = entries.find((e) => e.path === "bundle-manifest.json");
    const manifestJson = manifestEntry
      ? (JSON.parse(manifestEntry.data.toString("utf8")) as { version?: string })
      : {};
    const nextVersion = manifestJson.version ?? "0.0.0";

    const vendorRoot = path.join(absWs, ".mehan-studio");
    rmSync(path.join(vendorRoot, "packages"), { recursive: true, force: true });
    rmSync(path.join(vendorRoot, "starter-workspace"), { recursive: true, force: true });
    rmSync(path.join(absWs, ".agents"), { recursive: true, force: true });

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
        const dst = path.resolve(vendorRoot, entry.path);
        if (!dst.startsWith(`${vendorRoot}${path.sep}`)) {
          throw new Error(`Refusing tar-slip bundle path: ${entry.path}`);
        }
        mkdirSync(path.dirname(dst), { recursive: true });
        writeFileSync(dst, entry.data);
        if (entry.path.startsWith("bin/") && entry.path.endsWith(".mjs")) {
          try {
            chmodSync(dst, 0o755);
          } catch {
            // Ignore chmod on Windows filesystems
          }
        }
      }

      if (entry.path.startsWith("starter-workspace/")) {
        const rel = entry.path.slice("starter-workspace/".length);
        const isAllowedRefresh =
          rel === "AGENTS.md" ||
          rel === "mcp_config.json" ||
          rel === "episodes/AGENTS.md" ||
          rel.startsWith(".agents/");
        if (isAllowedRefresh) {
          const dst = path.resolve(absWs, rel);
          if (!dst.startsWith(`${absWs}${path.sep}`)) {
            throw new Error(`Refusing tar-slip starter path: ${entry.path}`);
          }
          mkdirSync(path.dirname(dst), { recursive: true });
          writeFileSync(dst, entry.data);
        }
      }
    }

    mkdirSync(vendorRoot, { recursive: true });
    writeFileSync(
      path.join(vendorRoot, "bundle-meta.json"),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          version: nextVersion,
          bundleSha256,
          upgradedAtIso: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    // Ensure node_modules/.bin/{mstudio,short} shims exist even when buyer runs zero-install offline
    const dotBinDir = path.join(absWs, "node_modules", ".bin");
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

    return {
      upgradedWorkspace: absWs,
      upgradedVersion: nextVersion,
      bundleSha256,
      refreshedPaths: refreshTargets,
    };
  }

  const templateDir = opts.templateDir ?? resolveStarterTemplateDir(absWs);
  for (const rel of refreshTargets) {
    const src = path.join(templateDir, rel);
    const dst = path.join(absWs, rel);
    if (existsSync(src)) {
      mkdirSync(path.dirname(dst), { recursive: true });
      cpSync(src, dst, { recursive: true, force: true });
    }
  }

  return { upgradedWorkspace: absWs, refreshedPaths: refreshTargets };
}

/**
 * `mstudio node`: the local Studio plus Turbo, so the web app (GitHub Pages) can hand this PC its
 * Final renders. Prints a pairing link that carries the per-boot key in the URL fragment (never
 * sent to any server).
 */
export async function startTurboNode(options: {
  workspaceDir: string;
  port?: number;
  allowedOrigins: string[];
  siteUrl: string;
}): Promise<{ url: string; pairUrl: string; close: () => Promise<void> }> {
  const running = await startStudioServer({
    workspaceDir: options.workspaceDir,
    port: options.port ?? 4321,
    turbo: {
      allowedOrigins: options.allowedOrigins,
      renderEpisode: async (ws, slug, o) => {
        const r = await renderEpisodeToPublishPack({
          workspaceDir: ws,
          episodeSlug: slug,
          ...(o.quality === "draft" ? { quality: "draft" as const, fps: 30 } : {}),
          signal: o.signal,
          onProgress: o.onProgress,
        });
        return { mp4Path: r.mp4Path };
      },
    },
  });
  const key = running.pairingKey;
  const pairUrl = `${options.siteUrl.replace(/#.*$/, "")}#turbo=${encodeURIComponent(running.url)}&key=${key}`;
  return { url: running.url, pairUrl, close: running.close };
}

export async function startMinimalDevServer(options: {
  workspaceDir: string;
  port?: number;
}): Promise<{ server: http.Server; url: string; close: () => Promise<void> }> {
  const running = await startStudioServer({
    workspaceDir: options.workspaceDir,
    port: options.port ?? 4321,
  });
  return {
    server: running.server,
    url: running.url,
    close: running.close,
  };
}
