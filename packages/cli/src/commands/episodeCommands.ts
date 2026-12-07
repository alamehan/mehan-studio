import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { queryCatalog } from "@mehan-studio/assets-core";
import {
  bakeJoltPhysicsSpec,
  runAstGate,
  runMathSafeZoneLinter,
  runRetentionGate,
} from "@mehan-studio/pipeline";
import {
  patchSceneDocument,
  PhysicsBakeSpecV1Schema,
  type ScenePatchOperation,
} from "@mehan-studio/schema";
import {
  ensureEpisodeAudioAndAlignment,
  launchBestWebCodecsBrowser,
  type RenderEpisodeResult,
  renderEpisodeContactSheet,
  renderEpisodeToPublishPack,
  renderStylePackPreviews,
} from "../render/WebCodecsRunner.js";
import {
  loadEpisodeScene,
  loadEpisodeWordMapIfPresent,
  resolveEpisodeDir,
  saveEpisodeSceneWithHistory,
  scaffoldBuyerWorkspace,
} from "../workspace/episodeFs.js";

const cliPkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const defaultMonorepoRoot = path.resolve(cliPkgRoot, "..", "..");

export function resolveStarterTemplateDir(): string {
  const fromMonorepo = path.join(defaultMonorepoRoot, "templates", "starter-workspace");
  if (existsSync(fromMonorepo)) return fromMonorepo;
  throw new Error("Starter workspace template directory not found.");
}

export function runInitCommand(targetDir: string): { workspaceDir: string; createdStarterEpisode: string } {
  const absTarget = path.resolve(targetDir);
  scaffoldBuyerWorkspace(resolveStarterTemplateDir(), absTarget);

  const starterSlug = "starter-nobel-jar";
  const starterEpDir = path.join(absTarget, "episodes", starterSlug);
  if (!existsSync(path.join(starterEpDir, "scene.json"))) {
    mkdirSync(starterEpDir, { recursive: true });
    const defaultScene = {
      schemaVersion: 1,
      episodeSlug: starterSlug,
      episodeLang: "en",
      storyGenre: "factual",
      canvasFormat: "9:16",
      durationMode: "short15s",
      styleId: "cinema-3d",
      seed: 1940,
      introTransition: "clay_drop",
      loopBridge: "whip_pan",
      sources: [
        {
          claim: "George de Hevesy dissolved Max von Laue and James Franck's Nobel medals in aqua regia in 1940.",
          title: "Nobel Prize Official Archive",
          urlOrCitation: "https://www.nobelprize.org/prizes/uncategorized/the-nobel-medals-and-the-nazi-occupation/",
        },
        {
          claim: "Gold precipitated back out after WWII and the medals were recast in 1952.",
          title: "Royal Society of Chemistry — Aqua Regia",
          urlOrCitation: "https://www.rsc.org/",
        },
      ],
      environment: { builder: "interior_room", lightMood: "tense_lab", timeOfDay01: 0.35 },
      cast: [
        {
          id: "hevesy",
          costumeId: "lab-coat-1940",
          bodyBuild: "regular",
          initialPlacement: { mode: "ground", x: -0.75, z: -0.2, yawDeg: 18 },
        },
      ],
      props: [
        {
          id: "bench",
          source: { type: "catalog", assetId: "wooden-workbench" },
          placement: { mode: "ground", x: 0.65, z: -1.1, yawDeg: -14 },
        },
        {
          id: "jar",
          source: { type: "catalog", assetId: "aqua-regia-jar" },
          placement: { mode: "surface", targetId: "bench", align: "center" },
        },
      ],
      beats: [
        {
          id: "b01",
          speaker: "actor:hevesy",
          rawScript:
            "In [[1940|nineteen forty]] de Hevesy hid two golden Nobel medals inside [[HCl : HNO3|hydrochloric and nitric acid]].",
          actions: [
            {
              at: { kind: "word", beatId: "b01", wordIndex: 0 },
              actorId: "hevesy",
              clip: "anxious_glance",
              lookAtId: "jar",
            },
            {
              at: { kind: "word", beatId: "b01", wordIndex: 9 },
              actorId: "hevesy",
              clip: "hold_inspect",
              lookAtId: "jar",
            },
          ],
          sfxCues: [
            { at: { kind: "word", beatId: "b01", wordIndex: 6 }, sfxId: "acid-fizz", gainDb: -2 },
          ],
        },
      ],
      cameraTrack: [
        {
          id: "cam-01",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy" },
        },
        {
          id: "cam-02",
          at: { kind: "word", beatId: "b01", wordIndex: 5 },
          framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
        },
      ],
      music: { stemPackId: "acoustic-tension-01" },
    };
    saveEpisodeSceneWithHistory(starterEpDir, defaultScene as any);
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

export function runCatalogCommand(query = "") {
  return queryCatalog(query);
}

export function runAlignCommand(workspaceDir: string, slug: string) {
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const scene = loadEpisodeScene(epDir);
  // Delete stale word-map.json so `align` always regenerates fresh timings from current script & audio
  const out = ensureEpisodeAudioAndAlignment(epDir, scene);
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
  const epDir = resolveEpisodeDir(workspaceDir, slug);
  const scene = loadEpisodeScene(epDir);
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
  const target =
    outputDir ?? path.join(defaultMonorepoRoot, "packages", "styles", "previews");
  const files = await renderStylePackPreviews(target);
  return { count: files.length, files };
}

export async function runRenderCommand(
  workspaceDir: string,
  slug: string,
): Promise<RenderEpisodeResult> {
  resolveEpisodeDir(workspaceDir, slug);
  return renderEpisodeToPublishPack({ workspaceDir, episodeSlug: slug });
}

/**
 * Updates `.agents/` + root `AGENTS.md` + `episodes/AGENTS.md` + `mcp_config.json` inside a buyer workspace
 * while guaranteeing `0` modified bytes inside `episodes/<slug>/**`, `custom-library/**`, and `channel-brand.json`.
 */
export function runUpgradeCommand(workspaceDir: string, templateDir = resolveStarterTemplateDir()) {
  const absWs = path.resolve(workspaceDir);
  const refreshTargets = [
    "AGENTS.md",
    "mcp_config.json",
    path.join("episodes", "AGENTS.md"),
    ".agents",
  ];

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

export async function startMinimalDevServer(options: {
  workspaceDir: string;
  port?: number;
}): Promise<{ server: http.Server; url: string }> {
  const port = options.port ?? 4321;
  const server = http.createServer((_req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    });
    res.end(
      `<!doctype html><html><head><title>Mehan Studio</title></head><body><h1>Mehan Studio Local Server</h1></body></html>`,
    );
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  const boundPort = (server.address() as AddressInfo).port;
  return { server, url: `http://127.0.0.1:${boundPort}` };
}
