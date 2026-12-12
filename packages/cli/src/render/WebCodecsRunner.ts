import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import fsPromises from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerCustomCatalogProps } from "@mehan-studio/assets-core";
import { getCanvasSafeZoneSpec, resolveScultaRuntimeAssetId } from "@mehan-studio/engine";
import {
  alignEpisodeBeats,
  type BeatVoiceClip,
  computeSand3dRuntimeAssetId,
  decodeWavToStereo,
  encodeWavStereo16,
  extractSand3dPackAssetGlbSync,
  extractSand3dPackRecordGlbSync,
  findSand3dPackEntryByOriginSync,
  getSand3dPackVaultStatsSync,
  loadWorkspaceAssetBankSync,
  loadWorkspaceMotionBankSync,
  resolveSceneReferencedSand3dPackEntriesSync,
  measureEbuR128,
  renderOfflineMix,
  resolveAndCompileSand3dAsset,
  runAstGate,
  type Sand3dDatasetShortId,
  pickRelevantSand3dVaultMatch,
  readBeatTimingsFromDir,
  selectKokoroVoiceForBeat,
  synthesizeDeterministicDraftSpeech,
  synthesizeKokoroNeuralNode,
  loadScultaCompilerNode,
} from "@mehan-studio/pipeline";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { BUILTIN_STYLE_PACKS, type StyleQualityTier } from "@mehan-studio/styles";
import type { Browser } from "playwright";
import { type FrameProbeSample, type Mp4ProbeResult, probeMp4File } from "../qa/Mp4Probe.js";
import { loadEpisodeScene, loadEpisodeWordMapIfPresent } from "../workspace/episodeFs.js";

const cliRequire = createRequire(import.meta.url);
const hereDir = path.dirname(fileURLToPath(import.meta.url));
const prebuiltBrowserHarnessPath = path.join(hereDir, "browser-harness.js");
const cliPkgRoot = existsSync(path.join(hereDir, "..", "packages", "cli", "package.json"))
  ? path.resolve(hereDir, "..", "packages", "cli")
  : path.resolve(hereDir, "..", "..");

export interface BrowserChannelInfo {
  browser: Browser;
  channelUsed: string;
}

export async function launchBestWebCodecsBrowser(): Promise<BrowserChannelInfo> {
  const { chromium } = await import("playwright").catch(() =>
    Promise.resolve(cliRequire("playwright") as typeof import("playwright")),
  );
  const args =
    process.platform === "win32"
      ? ["--use-angle=d3d11"]
      : process.platform === "darwin"
        ? ["--use-angle=metal"]
        : [];

  for (const channel of ["chrome", "msedge"] as const) {
    try {
      const browser = await chromium.launch({ channel, headless: true, args });
      return { browser, channelUsed: channel };
    } catch {
      // Fallback to next channel
    }
  }
  const browser = await chromium.launch({ headless: true, args });
  return { browser, channelUsed: "bundled-chromium" };
}

export function resolveSafeTakePath(episodeDir: string, reqUrl: string): string | null {
  const cleanUrl = reqUrl.split("?")[0] ?? "";
  if (!cleanUrl.startsWith("/takes/")) return null;
  const takesRoot = path.resolve(episodeDir, "takes");
  const candidate = path.resolve(episodeDir, cleanUrl.slice(1));
  const rel = path.relative(takesRoot, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel) || !existsSync(candidate)) {
    return null;
  }
  return candidate;
}

/**
 * Ensures an episode has `word-map.json`, `word-digest.txt`, and `-14 LUFS` `audio/master-mix.wav`.
 */
export function ensureEpisodeAudioAndAlignment(
  episodeDir: string,
  scene: SceneDocumentV1,
  options: { forceRealign?: boolean } = {},
): {
  wordMap: EpisodeWordMap;
  masterWavPath: string;
} {
  const audioDir = path.join(episodeDir, "audio");
  mkdirSync(audioDir, { recursive: true });
  const masterWavPath = path.join(audioDir, "master-mix.wav");
  const existingWordMap = options.forceRealign ? undefined : loadEpisodeWordMapIfPresent(episodeDir);

  if (!options.forceRealign && existingWordMap && existsSync(masterWavPath)) {
    return { wordMap: existingWordMap, masterWavPath };
  }

  const beatAudios = new Map<string, ReturnType<typeof synthesizeDeterministicDraftSpeech>>();
  for (const beat of scene.beats) {
    if (beat.recordedAudioPath) {
      const customPath = path.resolve(episodeDir, beat.recordedAudioPath);
      if (!customPath.startsWith(path.resolve(episodeDir) + path.sep) || !existsSync(customPath)) {
        throw new Error(
          `Missing recordedAudioPath '${beat.recordedAudioPath}' for beat '${beat.id}'.`,
        );
      }
      if (!customPath.endsWith(".wav")) {
        throw new Error(
          `Unsupported recordedAudioPath '${beat.recordedAudioPath}' for offline PCM mixer; provide 16-bit PCM '.wav' (e.g. from MicDspProcessor or mstudio align).`,
        );
      }
      beatAudios.set(beat.id, decodeWavToStereo(readFileSync(customPath)));
      continue;
    }
    const implicitWavPath = path.join(audioDir, `${beat.id}.wav`);
    if (existsSync(implicitWavPath)) {
      beatAudios.set(beat.id, decodeWavToStereo(readFileSync(implicitWavPath)));
      continue;
    }
    const pitch = beat.speaker === "narrator" ? 132 : 154;
    beatAudios.set(
      beat.id,
      synthesizeDeterministicDraftSpeech({ rawScript: beat.rawScript, voicePitchHz: pitch }),
    );
  }

  // Same timing as the studio's preview and animatic (Draft = Final): Edge word times when the
  // voices came with them, and the studio's pause between lines.
  const aligned = alignEpisodeBeats({
    scene,
    beatAudios,
    beatTimings: readBeatTimingsFromDir(episodeDir, scene),
  });
  const voiceClips: BeatVoiceClip[] = aligned.wordMap.beats
    .filter((b) => beatAudios.has(b.beatId))
    .map((b) => ({
      beatId: b.beatId,
      startSec: b.startSec,
      audio: beatAudios.get(b.beatId)!,
    }));

  // Guarantee exact rational frame alignment (`totalFrames / 60`) for zero A/V drift
  const fps = 60;
  const snappedTotalFrames = Math.max(fps, Math.ceil(aligned.wordMap.totalDurationSec * fps));
  const snappedDurationSec = Number((snappedTotalFrames / fps).toFixed(6));
  const snappedWordMap: EpisodeWordMap = {
    ...aligned.wordMap,
    totalDurationSec: snappedDurationSec,
  };

  const mix = renderOfflineMix({
    scene,
    wordMap: snappedWordMap,
    voiceClips,
    sampleRate: 48000,
    targetLufs: -14.0,
  });

  // Trim/pad master PCM to exact `snappedTotalFrames * (48000 / 60)` = `snappedTotalFrames * 800` samples!
  const exactPcmFrames = snappedTotalFrames * 800;
  const exactL = new Float32Array(exactPcmFrames);
  const exactR = new Float32Array(exactPcmFrames);
  exactL.set(mix.master.left.subarray(0, Math.min(exactPcmFrames, mix.master.left.length)));
  exactR.set(mix.master.right.subarray(0, Math.min(exactPcmFrames, mix.master.right.length)));

  writeFileSync(
    path.join(episodeDir, "word-map.json"),
    `${JSON.stringify(snappedWordMap, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(path.join(episodeDir, "word-digest.txt"), aligned.wordDigestText, "utf8");
  writeFileSync(
    masterWavPath,
    encodeWavStereo16({ sampleRate: 48000, left: exactL, right: exactR }),
  );

  return { wordMap: snappedWordMap, masterWavPath };
}

export async function buildEpisodeBrowserBundle(
  episodeDir: string,
  workspaceDir: string,
  scene: SceneDocumentV1,
): Promise<string> {
  const customPropImports: string[] = [];
  const customPropMapEntries: string[] = [];
  const customBeatImports: string[] = [];
  const customBeatMapEntries: string[] = [];

  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  const seenParametricMods = new Set<string>();
  for (let i = 0; i < allProps.length; i += 1) {
    const p = allProps[i]!;
    if (p.source.type !== "parametric") continue;
    const relMod = p.source.modulePath;
    if (seenParametricMods.has(relMod)) continue;
    seenParametricMods.add(relMod);
    const candidatePath = relMod.startsWith("custom-props/")
      ? path.join(workspaceDir, "custom-library", "props", path.basename(relMod))
      : path.join(episodeDir, relMod);
    if (!existsSync(candidatePath)) {
      throw new Error(`Missing parametric prop module: ${relMod}`);
    }
    const astRes = runAstGate(readFileSync(candidatePath, "utf8"), relMod);
    if (!astRes.ok) {
      throw new Error(
        `AstGate blocked ${relMod}: ${astRes.diagnostics.map((d) => d.message).join("; ")}`,
      );
    }
    const varName = `__customProp_${i}`;
    customPropImports.push(`import ${varName} from ${JSON.stringify(candidatePath)};`);
    customPropMapEntries.push(`[${JSON.stringify(relMod)}, ${varName}]`);
  }

  for (let i = 0; i < scene.beats.length; i += 1) {
    const b = scene.beats[i]!;
    if (!b.customBeatModule) continue;
    const candidatePath = path.join(episodeDir, b.customBeatModule);
    if (!existsSync(candidatePath)) {
      throw new Error(`Missing customBeatModule: ${b.customBeatModule}`);
    }
    const astRes = runAstGate(readFileSync(candidatePath, "utf8"), b.customBeatModule);
    if (!astRes.ok) {
      throw new Error(
        `AstGate blocked ${b.customBeatModule}: ${astRes.diagnostics.map((d) => d.message).join("; ")}`,
      );
    }
    const varName = `__customBeat_${i}`;
    customBeatImports.push(`import ${varName} from ${JSON.stringify(candidatePath)};`);
    customBeatMapEntries.push(`[${JSON.stringify(b.customBeatModule)}, ${varName}]`);
  }

  // Standalone commercial bundle fast-path: use prebuilt `.mehan-studio/bin/browser-harness.js`
  // so buyer workspaces need zero @mehan-studio/*, three, or mediabunny packages in node_modules.
  if (existsSync(prebuiltBrowserHarnessPath)) {
    const baseHarnessJs = readFileSync(prebuiltBrowserHarnessPath, "utf8");
    if (customPropImports.length === 0 && customBeatImports.length === 0) {
      return baseHarnessJs;
    }

    const overlaySource = `
      ${customPropImports.join("\n")}
      ${customBeatImports.join("\n")}
      const __h = globalThis.__MS_HARNESS;
      for (const [k, v] of [${customPropMapEntries.join(",")}]) __h.customProps.set(k, v);
      for (const [k, v] of [${customBeatMapEntries.join(",")}]) __h.customBeats.set(k, v);
    `;
    const esbuildMod = await import("esbuild");
    const overlayBuilt = await esbuildMod.build({
      stdin: {
        contents: overlaySource,
        resolveDir: workspaceDir,
        loader: "ts",
      },
      plugins: [
        {
          name: "ms-prebuilt-harness-globals",
          setup(build) {
            build.onResolve({ filter: /^(@mehan-studio\/sdk-sandbox|three)$/ }, (args) => ({
              path: args.path,
              namespace: "ms-harness-global",
            }));
            build.onLoad({ filter: /.*/, namespace: "ms-harness-global" }, (args) => ({
              contents:
                args.path === "three"
                  ? "module.exports = globalThis.__MS_HARNESS.THREE;"
                  : "module.exports = globalThis.__MS_HARNESS.SdkSandbox;",
              loader: "js",
            }));
          },
        },
      ],
      bundle: true,
      format: "iife",
      platform: "browser",
      write: false,
    });
    return `${baseHarnessJs}\n${overlayBuilt.outputFiles[0]!.text}`;
  }

  const entrySource = `
    import * as Engine from "@mehan-studio/engine";
    import * as Styles from "@mehan-studio/styles";
    import * as Schema from "@mehan-studio/schema";
    import * as MB from "mediabunny";
    ${customPropImports.join("\n")}
    ${customBeatImports.join("\n")}

    window.__MS_HARNESS = {
      Engine,
      Styles,
      Schema,
      MB,
      customProps: new Map([${customPropMapEntries.join(",")}]),
      customBeats: new Map([${customBeatMapEntries.join(",")}]),
    };
  `;

  const esbuildMod = await import("esbuild");
  const sdkSandboxEntry = cliRequire.resolve("@mehan-studio/sdk-sandbox");
  const engineEntry = cliRequire.resolve("@mehan-studio/engine");
  const threeCjsEntry = createRequire(engineEntry).resolve("three");
  const threePkgRoot = path.dirname(path.dirname(threeCjsEntry));
  const threeEsmEntry = path.join(path.dirname(threeCjsEntry), "three.module.js");

  const built = await esbuildMod.build({
    stdin: {
      contents: entrySource,
      resolveDir: cliPkgRoot,
      loader: "ts",
    },
    plugins: [
      {
        name: "ms-exact-three-and-sandbox-resolver",
        setup(build) {
          build.onResolve({ filter: /^@mehan-studio\/sdk-sandbox$/ }, () => ({
            path: sdkSandboxEntry,
          }));
          build.onResolve({ filter: /^three$/ }, () => ({
            path: threeEsmEntry,
          }));
          build.onResolve({ filter: /^three\/examples\/jsm\// }, (args) => ({
            path: path.join(
              threePkgRoot,
              "examples",
              "jsm",
              args.path.slice("three/examples/jsm/".length),
            ),
          }));
        },
      },
    ],
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
  });

  return built.outputFiles[0]!.text;
}

export interface RenderEpisodeOptions {
  workspaceDir: string;
  episodeSlug: string;
  fps?: number;
  quality?: StyleQualityTier;
  /**
   * Final sub-frames per frame (motion blur + supersampling). Default: 8 for ultra, 1 for draft.
   * The same value gives the same film on every device.
   */
  subframes?: number;
  /**
   * Stops the render. Finished GOPs stay on disk, so running the same render again resumes
   * where this one stopped.
   */
  signal?: AbortSignal;
  /** Frames finished so far (called every few frames). */
  onProgress?: (done: number, total: number) => void;
}

export interface RenderEpisodeResult {
  publishPackDir: string;
  mp4Path: string;
  thumbnails: string[];
  browserChannel: string;
  videoCodec: string;
  audioCodec: string;
  totalFrames: number;
  /** Final sub-frames per frame used for this render. */
  subframes: number;
  /** First frame rendered in this run; above 0 when an interrupted render was resumed. */
  resumedFromFrame: number;
  backwardHeaderSeeks: number;
  peakNodeRssMb: number;
  probe: Mp4ProbeResult;
}

async function ensureNeuralVoicesOnDiskForRender(
  episodeDir: string,
  scene: SceneDocumentV1,
): Promise<void> {
  const audioDir = path.join(episodeDir, "audio");
  const masterWavPath = path.join(audioDir, "master-mix.wav");
  if (loadEpisodeWordMapIfPresent(episodeDir) && existsSync(masterWavPath)) {
    return;
  }
  mkdirSync(audioDir, { recursive: true });
  let synthesizedAny = false;
  let warnedWebVoice = false;

  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    const explicitPath = beat.recordedAudioPath
      ? path.resolve(episodeDir, beat.recordedAudioPath)
      : null;
    if (explicitPath && existsSync(explicitPath)) continue;

    const implicitWavPath = path.join(audioDir, `${beat.id}.wav`);
    if (existsSync(implicitWavPath)) continue;

    const voiceId = selectKokoroVoiceForBeat(scene, beat, i);
    if (scene.episodeLang.startsWith("id") && !warnedWebVoice) {
      warnedWebVoice = true;
      console.warn(
        "[render] Indonesian lines without Ardi/Gadis voices are spoken by Kokoro. Make the voices in the studio first (Desk → Pre-production shows their state).",
      );
    }
    const synth = await synthesizeKokoroNeuralNode({
      rawScript: beat.rawScript,
      lang: scene.episodeLang,
      voiceId,
      speed: scene.speechSpeed ?? (scene.episodeLang.startsWith("id") ? 0.96 : 1.0),
    });
    writeFileSync(implicitWavPath, synth.wavBytes);
    synthesizedAny = true;
  }

  if (synthesizedAny) {
    ensureEpisodeAudioAndAlignment(episodeDir, scene, { forceRealign: true });
  }
}

export async function resolveSand3dGlbBase64ForRender(
  workspaceDir: string,
  scene: SceneDocumentV1,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const localBank = loadWorkspaceAssetBankSync(workspaceDir);
  registerCustomCatalogProps([
    ...localBank.manifest.entries.map((e) => e.catalogEntry),
    ...resolveSceneReferencedSand3dPackEntriesSync(workspaceDir, scene),
  ]);
  const cacheDir = path.join(workspaceDir, "custom-library", "sand3d");
  mkdirSync(cacheDir, { recursive: true });

  for (const actor of scene.cast) {
    if (actor.rigStyle === "custom_glb" && actor.assetId) {
      const bankGlb =
        localBank.glbBytesById.get(actor.assetId) ??
        extractSand3dPackAssetGlbSync(workspaceDir, actor.assetId);
      if (bankGlb && !out[actor.assetId]) {
        out[actor.assetId] = Buffer.from(bankGlb).toString("base64");
      }
    } else if (actor.rigStyle === "alamehan" || actor.rigStyle === "alamehan_npc") {
      const targetId =
        actor.assetId ??
        (actor.rigStyle === "alamehan_npc" ? "bank-alamehan-npc" : "bank-alamehan-character");
      const bankGlb =
        localBank.glbBytesById.get(targetId) ??
        extractSand3dPackAssetGlbSync(workspaceDir, targetId);
      if (bankGlb && !out[targetId]) {
        out[targetId] = Buffer.from(bankGlb).toString("base64");
      }
    }
  }

  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  for (const prop of allProps) {
    if (prop.source.type === "catalog") {
      const bankGlb =
        localBank.glbBytesById.get(prop.source.assetId) ??
        extractSand3dPackAssetGlbSync(workspaceDir, prop.source.assetId);
      if (bankGlb && !out[prop.source.assetId]) {
        out[prop.source.assetId] = Buffer.from(bankGlb).toString("base64");
      }
      continue;
    }
    if (prop.source.type === "sculta") {
      // The AI's own model, compiled here so the render page needs no engine of its own.
      const runtimeId = resolveScultaRuntimeAssetId(prop.source);
      if (out[runtimeId]) continue;
      try {
        const compile = await loadScultaCompilerNode();
        out[runtimeId] = Buffer.from(await compile(prop.source.script)).toString("base64");
      } catch {
        // Reported when the film was built; the stand-in renders.
      }
      continue;
    }
    if (prop.source.type !== "sand3d" || scene.assetPolicy === "local_only") continue;
    const runtimeId = computeSand3dRuntimeAssetId(prop.source);
    if (out[runtimeId]) continue;

    if (prop.source.dataset && prop.source.entryId) {
      const shardRec = findSand3dPackEntryByOriginSync(
        workspaceDir,
        prop.source.dataset,
        prop.source.entryId,
      );
      if (shardRec) {
        out[runtimeId] = Buffer.from(extractSand3dPackRecordGlbSync(shardRec)).toString("base64");
        continue;
      }
    }

    const cachedFile = path.join(cacheDir, `${runtimeId}.glb`);
    if (existsSync(cachedFile)) {
      out[runtimeId] = readFileSync(cachedFile).toString("base64");
      continue;
    }

    const vaultMatch = pickRelevantSand3dVaultMatch(workspaceDir, {
      query: prop.source.query,
      dataset: prop.source.dataset as Sand3dDatasetShortId | undefined,
    });
    if (vaultMatch) {
      const vaultGlb = extractSand3dPackAssetGlbSync(workspaceDir, vaultMatch.id);
      if (vaultGlb) {
        out[runtimeId] = Buffer.from(vaultGlb).toString("base64");
        continue;
      }
    }

    const vaultStats = getSand3dPackVaultStatsSync(workspaceDir);
    if (vaultStats.totalAssets > 0 && process.env.MEHAN_SAND3D_ALLOW_REMOTE !== "1") {
      continue;
    }

    const compiled = await resolveAndCompileSand3dAsset({
      query: prop.source.query,
      dataset: prop.source.dataset as Sand3dDatasetShortId | undefined,
      entryId: prop.source.entryId,
      timeoutMs: 8000,
    });
    if (compiled) {
      writeFileSync(path.join(cacheDir, `${compiled.runtimeAssetId}.glb`), compiled.conversion.glbBytes);
      if (compiled.runtimeAssetId !== runtimeId) {
        writeFileSync(cachedFile, compiled.conversion.glbBytes);
      }
      const b64 = Buffer.from(compiled.conversion.glbBytes).toString("base64");
      out[runtimeId] = b64;
      out[compiled.runtimeAssetId] = b64;
    }
  }

  return out;
}

/** Serves the resumable GOP store of one Final render from `gopDir` (meta.json + gop-N.bin). */
function handleGopStoreRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  route: string,
  gopDir: string,
): void {
  const send = (code: number, body?: string | Buffer, type = "application/json") => {
    res.writeHead(code, body === undefined ? {} : { "Content-Type": type });
    res.end(body);
  };
  const readBody = (done: (buf: Buffer) => void) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      try {
        done(Buffer.concat(chunks));
      } catch (err) {
        send(500, String(err), "text/plain");
      }
    });
  };
  const metaPath = path.join(gopDir, "meta.json");
  if (route === "meta") {
    if (req.method === "PUT") {
      readBody((buf) => {
        JSON.parse(buf.toString("utf8"));
        writeFileSync(metaPath, buf);
        send(200, '{"ok":true}');
      });
      return;
    }
    if (!existsSync(metaPath)) return send(404);
    return send(200, readFileSync(metaPath));
  }
  if (route === "gops") {
    const ids = readdirSync(gopDir)
      .map((f) => /^gop-(\d+)\.bin$/.exec(f)?.[1])
      .filter((x): x is string => x !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
    return send(200, JSON.stringify(ids));
  }
  if (route === "clear" && req.method === "POST") {
    for (const f of readdirSync(gopDir)) rmSync(path.join(gopDir, f), { force: true });
    return send(200, '{"ok":true}');
  }
  const m = /^gop\/(\d{1,7})$/.exec(route);
  if (m) {
    const file = path.join(gopDir, `gop-${Number(m[1])}.bin`);
    if (req.method === "PUT") {
      readBody((buf) => {
        // Write then rename: a crash never leaves a half-written GOP that looks complete.
        writeFileSync(`${file}.tmp`, buf);
        renameSync(`${file}.tmp`, file);
        send(200, '{"ok":true}');
      });
      return;
    }
    if (!existsSync(file)) return send(404);
    return send(200, readFileSync(file), "application/octet-stream");
  }
  send(404);
}

/**
 * Streams a `60fps` episode render via WebCodecs + Mediabunny `StreamTarget` (`X-Write-Offset` random-access sink),
 * runs 6-check `Mp4Probe`, and promotes `publish-pack/` (`short.mp4`, `thumbnail-01..03.png`, `description.md`, `sources.json`).
 */
export async function renderEpisodeToPublishPack(
  options: RenderEpisodeOptions,
): Promise<RenderEpisodeResult> {
  const fps = options.fps ?? 60;
  const quality = options.quality ?? "ultra";
  const episodeDir = path.resolve(options.workspaceDir, "episodes", options.episodeSlug);
  const scene = loadEpisodeScene(episodeDir);
  await ensureNeuralVoicesOnDiskForRender(episodeDir, scene);
  const localBankCatalogEntries = [
    ...loadWorkspaceAssetBankSync(options.workspaceDir).manifest.entries.map(
      (e) => e.catalogEntry,
    ),
    ...resolveSceneReferencedSand3dPackEntriesSync(options.workspaceDir, scene),
  ];
  const customMotionLibraries = loadWorkspaceMotionBankSync(options.workspaceDir).libraries;
  const sand3dGlbMap = await resolveSand3dGlbBase64ForRender(options.workspaceDir, scene);
  const { wordMap, masterWavPath } = ensureEpisodeAudioAndAlignment(episodeDir, scene);

  const masterAudio = decodeWavToStereo(readFileSync(masterWavPath));
  const loudnessReport = measureEbuR128(masterAudio);
  const bundleJs = await buildEpisodeBrowserBundle(episodeDir, options.workspaceDir, scene);

  const subframes = Math.max(1, Math.min(32, Math.round(options.subframes ?? (quality === "draft" ? 1 : 8))));
  const renderId = randomUUID();
  const rendersCacheDir = path.join(episodeDir, ".cache", "renders");
  mkdirSync(rendersCacheDir, { recursive: true });
  // Resumable Final render: encoded GOPs persist on disk under a key that changes whenever the
  // film, the engine bundle or the render settings change, so a re-run continues where it stopped.
  const renderKey = createHash("sha256")
    .update(bundleJs)
    .update(JSON.stringify(scene))
    .update(JSON.stringify(wordMap))
    .update(JSON.stringify({ fps, quality, subframes }))
    .digest("hex")
    .slice(0, 32);
  const gopsRoot = path.join(rendersCacheDir, "gops");
  const gopDir = path.join(gopsRoot, renderKey);
  mkdirSync(gopDir, { recursive: true });
  // Drop stale stores from earlier versions of this film.
  for (const old of readdirSync(gopsRoot)) {
    if (old !== renderKey) rmSync(path.join(gopsRoot, old), { recursive: true, force: true });
  }
  const partMp4Path = path.join(rendersCacheDir, `${renderId}.part.mp4`);
  const fh = await fsPromises.open(partMp4Path, "w+");

  let backwardHeaderSeeks = 0;
  let maxWrittenEnd = 0;
  let peakNodeRssBytes = process.memoryUsage().rss;

  const server = http.createServer((req, res) => {
    const url = req.url ?? "/";

    if (req.method === "POST" && url === "/__render/chunk") {
      const reqId = req.headers["x-render-id"];
      if (reqId !== renderId) {
        res.writeHead(403);
        res.end("Invalid render ID");
        return;
      }
      const writeOffset = Number(req.headers["x-write-offset"] ?? "0");
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", async () => {
        try {
          const buf = Buffer.concat(chunks);
          if (writeOffset < maxWrittenEnd) {
            backwardHeaderSeeks += 1;
          }
          await fh.write(buf, 0, buf.byteLength, writeOffset);
          maxWrittenEnd = Math.max(maxWrittenEnd, writeOffset + buf.byteLength);
          const rss = process.memoryUsage().rss;
          if (rss > peakNodeRssBytes) peakNodeRssBytes = rss;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end('{"ok":true}');
        } catch (err) {
          res.writeHead(500);
          res.end(String(err));
        }
      });
      return;
    }

    if (url.startsWith("/__render/store/")) {
      if (req.headers["x-render-id"] !== renderId) {
        res.writeHead(403);
        res.end("Invalid render ID");
        return;
      }
      handleGopStoreRequest(req, res, url.slice("/__render/store/".length), gopDir);
      return;
    }

    if (url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundleJs);
      return;
    }

    if (url === "/master-mix.wav") {
      const wavBuf = readFileSync(masterWavPath);
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": wavBuf.byteLength });
      res.end(wavBuf);
      return;
    }

    if (url.startsWith("/takes/")) {
      const takePath = resolveSafeTakePath(episodeDir, url);
      if (takePath) {
        const bin = readFileSync(takePath);
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        res.end(bin);
        return;
      }
      res.writeHead(404);
      res.end();
      return;
    }

    const spec = getCanvasSafeZoneSpec(scene.canvasFormat);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body style="margin:0;background:#000;">
      <canvas id="stage" width="${spec.widthPx}" height="${spec.heightPx}"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  let browser: Browser | undefined;
  try {
    const launched = await launchBestWebCodecsBrowser();
    browser = launched.browser;
    const page = await browser.newPage();
    page.setDefaultTimeout(300_000);
    if (options.onProgress) {
      const report = options.onProgress;
      await page.exposeFunction("__msProgress", (done: number, total: number) => report(done, total));
    }
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
    options.signal?.throwIfAborted();
    // Cancelling sets a flag the page checks between frames; the render stops at a frame boundary.
    const onAbort = () => {
      void page.evaluate(() => {
        (window as unknown as { __MS_ABORT?: boolean }).__MS_ABORT = true;
      }).catch(() => undefined);
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const browserResult = await page.evaluate(
      async (payload) => {
        const { Engine, Schema, MB, customProps, customBeats } = (
          window as unknown as { __MS_HARNESS: Record<string, any> }
        ).__MS_HARNESS;

        const {
          sceneData,
          wordMapData,
          fpsVal,
          qualityVal,
          renderIdVal,
          renderKeyVal,
          subframesVal,
          sand3dGlbBase64Map,
          customCatalogProps,
          customMotionLibs,
        } = payload;
        if (
          Array.isArray(customCatalogProps) &&
          typeof Engine.registerCustomCatalogProps === "function"
        ) {
          Engine.registerCustomCatalogProps(customCatalogProps);
        }
        if (
          Array.isArray(customMotionLibs) &&
          typeof Engine.registerCustomMotionLibraries === "function"
        ) {
          Engine.registerCustomMotionLibraries(customMotionLibs);
        }
        if (sand3dGlbBase64Map && typeof Engine.registerExternalGlbBytes === "function") {
          for (const [id, b64] of Object.entries(sand3dGlbBase64Map as Record<string, string>)) {
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
            Engine.registerExternalGlbBytes(id, bytes);
          }
        }
        const canvas = document.getElementById("stage") as HTMLCanvasElement;
        const stage = new Engine.StageRuntime({ canvas, quality: qualityVal });

        const bakedTracks = new Map<string, any>();
        for (const ref of sceneData.bakedTracks ?? []) {
          const resp = await fetch("/" + ref.binPath);
          if (resp.ok) {
            const ab = await resp.arrayBuffer();
            bakedTracks.set(ref.id, Schema.decodeTakeBuffer(new Uint8Array(ab)));
          }
        }

        const wavResp = await fetch("/master-mix.wav");
        const wavAb = await wavResp.arrayBuffer();
        const totalFrames = Math.max(1, Math.round(wordMapData.totalDurationSec * fpsVal));
        const expectedAudioSamples = Math.round((totalFrames / fpsVal) * 48000);
        const offlineCtx = new OfflineAudioContext(2, expectedAudioSamples, 48000);
        const decodedAudioBuf = await offlineCtx.decodeAudioData(wavAb);

        // Compute real 40ms-window vocal amplitude envelope for accurate 2.5D face lip-sync
        const lipSyncChannel = decodedAudioBuf.getChannelData(0);
        const lipSyncSampleRate = decodedAudioBuf.sampleRate || 48000;
        const speechRmsAt = (timeSec: number): number => {
          const center = Math.floor(timeSec * lipSyncSampleRate);
          const halfWin = Math.floor(lipSyncSampleRate * 0.02);
          const lo = Math.max(0, center - halfWin);
          const hi = Math.min(lipSyncChannel.length, center + halfWin);
          if (hi <= lo) return 0;
          let sumSq = 0;
          for (let i = lo; i < hi; i += 2) {
            const v = lipSyncChannel[i] ?? 0;
            sumSq += v * v;
          }
          const count = Math.max(1, Math.ceil((hi - lo) / 2));
          return Math.min(1, Math.sqrt(sumSq / count) * 4.5);
        };

        stage.loadEpisode({
          scene: sceneData,
          wordMap: wordMapData,
          customProps,
          customBeats,
          bakedTracks,
          speechRmsAt,
        });

        const storeFetch = (pathPart: string, init?: RequestInit) =>
          fetch("/__render/store/" + pathPart, {
            ...init,
            headers: { ...((init?.headers as Record<string, string>) ?? {}), "X-Render-Id": renderIdVal },
          });
        // Disk-backed GOP store served by the CLI: survives a crash or a cancelled run.
        const store = {
          async loadMeta() {
            const r = await storeFetch("meta");
            return r.ok ? await r.json() : null;
          },
          async saveMeta(meta: unknown) {
            const r = await storeFetch("meta", { method: "PUT", body: JSON.stringify(meta) });
            if (!r.ok) throw new Error("GOP store meta write failed: HTTP " + r.status);
          },
          async listGops() {
            const r = await storeFetch("gops");
            return r.ok ? ((await r.json()) as number[]) : [];
          },
          async putGop(_key: string, index: number, packets: unknown[]) {
            const r = await storeFetch("gop/" + index, {
              method: "PUT",
              body: Engine.encodePacketBlob(packets) as unknown as BodyInit,
            });
            if (!r.ok) throw new Error("GOP store write failed: HTTP " + r.status);
          },
          async getGop(_key: string, index: number) {
            const r = await storeFetch("gop/" + index);
            if (!r.ok) throw new Error("GOP " + index + " missing: HTTP " + r.status);
            return Engine.decodePacketBlob(new Uint8Array(await r.arrayBuffer()));
          },
          async clear() {
            await storeFetch("clear", { method: "POST" });
          },
        };

        const writable = new WritableStream({
          async write(chunk: { data: Uint8Array; position: number }) {
            const resp = await fetch("/__render/chunk", {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
                "X-Render-Id": renderIdVal,
                "X-Write-Offset": String(chunk.position),
              },
              body: chunk.data as unknown as BodyInit,
            });
            if (!resp.ok) {
              throw new Error("Chunk sink write failed: HTTP " + resp.status);
            }
          },
        });

        // 16x16 full-frame downsample canvas measures mean luma & motion hash across the ENTIRE
        // viewport (never mistaking a dark costume region for a full-screen black flash!)
        const probeCanvas = document.createElement("canvas");
        probeCanvas.width = 16;
        probeCanvas.height = 16;
        const pCtx = probeCanvas.getContext("2d", { willReadFrequently: true })!;
        const frameSamples: FrameProbeSample[] = [];

        const thumbIndices = new Set([
          Math.floor(totalFrames * 0.15),
          Math.floor(totalFrames * 0.5),
          Math.min(totalFrames - 1, Math.floor(totalFrames * 0.82)),
        ]);
        const thumbDataUrls: string[] = [];
        const ch0 = decodedAudioBuf.getChannelData(0);
        const ch1 = decodedAudioBuf.numberOfChannels > 1 ? decodedAudioBuf.getChannelData(1) : ch0;

        const cancel = new AbortController();
        const result = await Engine.runFinalRender({
          signal: cancel.signal,
          stage,
          canvas,
          fps: fpsVal,
          totalFrames,
          subframes: subframesVal,
          audio: { left: ch0, right: ch1, sampleRate: decodedAudioBuf.sampleRate },
          renderKey: renderKeyVal,
          store,
          // 2 MiB chunks keep memory low while minimizing HTTP round trips.
          createMp4Target: () => new MB.StreamTarget(writable, { chunked: true, chunkSize: 2 * 1024 * 1024 }),
          onFrame: (f: number) => {
            if ((window as unknown as { __MS_ABORT?: boolean }).__MS_ABORT) {
              cancel.abort(new Error("Render cancelled; finished parts are kept and the next run resumes."));
            }
            pCtx.drawImage(canvas, 0, 0, 16, 16);
            const rgba = pCtx.getImageData(0, 0, 16, 16).data;
            let sumY = 0;
            let h = 2166136261;
            for (let p = 0; p < rgba.length; p += 4) {
              const y = (rgba[p]! * 77 + rgba[p + 1]! * 150 + rgba[p + 2]! * 29) >> 8;
              sumY += y;
              h ^= y;
              h = Math.imul(h, 16777619);
            }
            frameSamples.push({ frameIndex: f, meanLuma01: sumY / (256 * 255), lumaHash: h >>> 0 });
            if (thumbIndices.has(f)) thumbDataUrls.push(canvas.toDataURL("image/png"));
            if (f > 0 && f % 300 === 0) stage.renderer.renderLists.dispose();
            if (f % 10 === 0 || f === totalFrames - 1) {
              void (window as unknown as { __msProgress?: (d: number, t: number) => void }).__msProgress?.(f + 1, totalFrames);
            }
          },
        });
        const videoCodec = result.videoCodec ?? "none";
        const audioCodec = result.audioCodec ?? "none";
        const resumedFromFrame = result.resumedFromFrame;
        stage.dispose();

        return {
          videoCodec,
          audioCodec,
          totalFrames,
          frameSamples,
          thumbDataUrls,
          resumedFromFrame,
        };
      },
      {
        sceneData: scene,
        wordMapData: wordMap,
        fpsVal: fps,
        qualityVal: quality,
        renderIdVal: renderId,
        renderKeyVal: renderKey,
        subframesVal: subframes,
        sand3dGlbBase64Map: sand3dGlbMap,
        customCatalogProps: localBankCatalogEntries,
        customMotionLibs: customMotionLibraries,
      },
    );

    options.signal?.removeEventListener("abort", onAbort);
    await fh.close();

    const probe = await probeMp4File({
      mp4Path: partMp4Path,
      canvasFormat: scene.canvasFormat,
      expectedDurationSec: wordMap.totalDurationSec,
      fps,
      loudnessReport,
      frameSamples: browserResult.frameSamples,
    });

    if (!probe.ok) {
      rmSync(partMp4Path, { force: true });
      throw new Error(`Mp4Probe rejected export:\n  - ${probe.failedChecks.join("\n  - ")}`);
    }

    // Atomic promotion into publish-pack/
    const publishPackDir = path.join(episodeDir, "publish-pack");
    mkdirSync(publishPackDir, { recursive: true });
    const finalMp4Path = path.join(publishPackDir, "short.mp4");
    rmSync(finalMp4Path, { force: true });
    renameSync(partMp4Path, finalMp4Path);

    const thumbnails: string[] = [];
    for (let i = 0; i < browserResult.thumbDataUrls.length; i += 1) {
      const thumbName = `thumbnail-0${i + 1}.png`;
      const thumbPath = path.join(publishPackDir, thumbName);
      const b64 = browserResult.thumbDataUrls[i]!.split(",")[1]!;
      writeFileSync(thumbPath, Buffer.from(b64, "base64"));
      thumbnails.push(thumbPath);
    }

    const descriptionMd = `# ${scene.episodeSlug}\n\n${scene.beats.map((b) => b.rawScript).join("\n\n")}\n`;
    writeFileSync(path.join(publishPackDir, "description.md"), descriptionMd, "utf8");
    writeFileSync(
      path.join(publishPackDir, "sources.json"),
      `${JSON.stringify(scene.sources, null, 2)}\n`,
      "utf8",
    );

    const peakNodeRssMb = Number((peakNodeRssBytes / (1024 * 1024)).toFixed(1));

    return {
      publishPackDir,
      mp4Path: finalMp4Path,
      thumbnails,
      browserChannel: launched.channelUsed,
      videoCodec: browserResult.videoCodec,
      audioCodec: browserResult.audioCodec,
      totalFrames: browserResult.totalFrames,
      subframes,
      resumedFromFrame: browserResult.resumedFromFrame,
      backwardHeaderSeeks,
      peakNodeRssMb,
      probe,
    };
  } finally {
    try {
      await fh.close();
    } catch {
      // Already closed
    }
    // A failed or cancelled run leaves no half-written MP4 (its GOPs stay for the resume).
    rmSync(partMp4Path, { force: true });
    if (browser) await browser.close();
    server.close();
  }
}

/**
 * Renders a single `3x3` keyframe contact sheet (`episodes/<slug>/.cache/contact-sheet.png`)
 * for low-token single-pass multimodal QA review.
 */
export async function renderEpisodeContactSheet(options: {
  workspaceDir: string;
  episodeSlug: string;
}): Promise<{ sheetPath: string; timestampsSec: number[] }> {
  const episodeDir = path.resolve(options.workspaceDir, "episodes", options.episodeSlug);
  const scene = loadEpisodeScene(episodeDir);
  const { wordMap } = ensureEpisodeAudioAndAlignment(episodeDir, scene);
  const bundleJs = await buildEpisodeBrowserBundle(episodeDir, options.workspaceDir, scene);
  const localBankCatalogEntries = [
    ...loadWorkspaceAssetBankSync(options.workspaceDir).manifest.entries.map(
      (e) => e.catalogEntry,
    ),
    ...resolveSceneReferencedSand3dPackEntriesSync(options.workspaceDir, scene),
  ];
  const customMotionLibrariesForSheet = loadWorkspaceMotionBankSync(options.workspaceDir).libraries;
  const sand3dGlbBase64 = await resolveSand3dGlbBase64ForRender(options.workspaceDir, scene);

  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);
  const tileW = Math.round(spec.widthPx / 3);
  const tileH = Math.round(spec.heightPx / 3);
  const sheetW = tileW * 3;
  const sheetH = tileH * 3;

  const server = http.createServer((req, res) => {
    if (req.url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundleJs);
      return;
    }
    if (req.url?.startsWith("/takes/")) {
      const takePath = resolveSafeTakePath(episodeDir, req.url);
      if (takePath) {
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        res.end(readFileSync(takePath));
        return;
      }
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body>
      <canvas id="stage" width="${tileW}" height="${tileH}"></canvas>
      <canvas id="sheet" width="${sheetW}" height="${sheetH}"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  let browser: Browser | undefined;
  try {
    const launched = await launchBestWebCodecsBrowser();
    browser = launched.browser;
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    const out = await page.evaluate(
      async ({
        sceneData,
        wordMapData,
        tileWidth,
        tileHeight,
        externalGlbMap,
        customCatalogProps,
        customMotionLibs,
      }) => {
        const { Engine, Schema, customProps, customBeats } = (
          window as unknown as { __MS_HARNESS: Record<string, any> }
        ).__MS_HARNESS;

        if (
          Array.isArray(customCatalogProps) &&
          typeof Engine.registerCustomCatalogProps === "function"
        ) {
          Engine.registerCustomCatalogProps(customCatalogProps);
        }
        if (
          Array.isArray(customMotionLibs) &&
          typeof Engine.registerCustomMotionLibraries === "function"
        ) {
          Engine.registerCustomMotionLibraries(customMotionLibs);
        }

        for (const [assetId, b64] of Object.entries(externalGlbMap)) {
          const binStr = atob(b64);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
          Engine.registerExternalGlbBytes(assetId, bytes);
        }

        const stageCanvas = document.getElementById("stage") as HTMLCanvasElement;
        const sheetCanvas = document.getElementById("sheet") as HTMLCanvasElement;
        const sCtx = sheetCanvas.getContext("2d")!;

        const stage = new Engine.StageRuntime({ canvas: stageCanvas, quality: "draft" });
        const bakedTracks = new Map<string, any>();
        for (const ref of sceneData.bakedTracks ?? []) {
          const resp = await fetch("/" + ref.binPath);
          if (resp.ok) {
            bakedTracks.set(ref.id, Schema.decodeTakeBuffer(new Uint8Array(await resp.arrayBuffer())));
          }
        }

        stage.loadEpisode({
          scene: sceneData,
          wordMap: wordMapData,
          customProps,
          customBeats,
          bakedTracks,
        });
        stage.resize(tileWidth, tileHeight);

        const dur = Math.max(1, wordMapData.totalDurationSec);
        const timestampsSec: number[] = [];
        for (let i = 0; i < 9; i += 1) {
          const t = Number((((i + 0.5) / 9) * dur).toFixed(2));
          timestampsSec.push(t);
          // Final frames: the gates judge the pixels the exported film will have.
          stage.renderFinalFrame(t, 60, { subframes: 8 });

          const col = i % 3;
          const row = Math.floor(i / 3);
          const dx = col * tileWidth;
          const dy = row * tileHeight;
          sCtx.drawImage(stageCanvas, dx, dy, tileWidth, tileHeight);

          sCtx.fillStyle = "rgba(15, 23, 42, 0.85)";
          sCtx.fillRect(dx + 12, dy + 12, 112, 34);
          sCtx.fillStyle = "#f8fafc";
          sCtx.font = "700 18px monospace";
          sCtx.fillText(`#${i + 1} ${t.toFixed(1)}s`, dx + 20, dy + 35);
        }

        stage.dispose();
        return { dataUrl: sheetCanvas.toDataURL("image/png"), timestampsSec };
      },
      {
        sceneData: scene,
        wordMapData: wordMap,
        tileWidth: tileW,
        tileHeight: tileH,
        externalGlbMap: sand3dGlbBase64,
        customCatalogProps: localBankCatalogEntries,
        customMotionLibs: customMotionLibrariesForSheet,
      },
    );

    const cacheDir = path.join(episodeDir, ".cache");
    mkdirSync(cacheDir, { recursive: true });
    const sheetPath = path.join(cacheDir, "contact-sheet.png");
    writeFileSync(sheetPath, Buffer.from(out.dataUrl.split(",")[1]!, "base64"));
    return { sheetPath, timestampsSec: out.timestampsSec };
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

/**
 * Deterministically renders `<styleId>.webp` preview cards for all registered `StylePack`s (`mstudio preview-styles`).
 */
export async function renderStylePackPreviews(outputDir: string): Promise<string[]> {
  mkdirSync(outputDir, { recursive: true });
  let js: string;
  if (existsSync(prebuiltBrowserHarnessPath)) {
    js = readFileSync(prebuiltBrowserHarnessPath, "utf8");
  } else {
    const esbuildMod = await import("esbuild");
    const bundle = await esbuildMod.build({
      stdin: {
        contents: `
          import * as Engine from "@mehan-studio/engine";
          import * as Styles from "@mehan-studio/styles";
          import * as Schema from "@mehan-studio/schema";
          window.__MS_PREVIEW = { Engine, Styles, Schema };
        `,
        resolveDir: cliPkgRoot,
        loader: "ts",
      },
      bundle: true,
      format: "iife",
      platform: "browser",
      write: false,
    });
    js = bundle.outputFiles[0]!.text;
  }

  const server = http.createServer((req, res) => {
    if (req.url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(js);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body>
      <canvas id="stage" width="640" height="360"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  let browser: Browser | undefined;
  try {
    const launched = await launchBestWebCodecsBrowser();
    browser = launched.browser;
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    const previews = await page.evaluate((styleIds) => {
      const { Engine } = (window as unknown as { __MS_PREVIEW: Record<string, any> }).__MS_PREVIEW;
      const canvas = document.getElementById("stage") as HTMLCanvasElement;
      const stage = new Engine.StageRuntime({ canvas, quality: "ultra" });

      const wordMap = {
        schemaVersion: 1,
        episodeSlug: "style-preview",
        totalDurationSec: 4,
        beats: [{ beatId: "b01", speaker: "actor:host", startSec: 0, endSec: 4, words: [] }],
      };

      const makeSceneForStyle = (sid: string) => {
        if (sid === "whitebox-lab") {
          return {
            schemaVersion: 1,
            episodeSlug: "style-preview",
            storyGenre: "promo",
            canvasFormat: "16:9",
            styleId: sid,
            seed: 19,
            environment: { builder: "whitebox_arena", lightMood: "studio_bright" },
            cast: [
              {
                id: "host",
                costumeId: "crash-test-suit",
                initialPlacement: { mode: "ground", x: -0.75, z: -0.35, yawDeg: 22 },
              },
            ],
            props: [
              {
                id: "car",
                source: { type: "catalog", assetId: "rage-sedan" },
                placement: { mode: "ground", x: 1.15, z: -1.45, yawDeg: -32 },
              },
              {
                id: "drum",
                source: { type: "catalog", assetId: "explosive-barrel" },
                placement: { mode: "ground", x: -1.55, z: -1.35, yawDeg: 0 },
              },
            ],
            beats: [
              {
                id: "b01",
                speaker: "actor:host",
                rawScript: "Mehan Studio",
                actions: [{ at: { kind: "sec", sec: 0 }, actorId: "host", clip: "point_camera" }],
              },
            ],
            cameraTrack: [
              {
                id: "c1",
                at: { kind: "sec", sec: 0 },
                framing: {
                  kind: "manual",
                  position: [0.35, 1.55, 3.1],
                  target: [0.15, 0.98, -0.8],
                  fovDeg: 38,
                },
              },
            ],
            music: { stemPackId: "whitebox-telemetry-01" },
          };
        }

        if (sid === "illustrated-2d") {
          return {
            schemaVersion: 1,
            episodeSlug: "style-preview",
            storyGenre: "promo",
            canvasFormat: "16:9",
            styleId: sid,
            seed: 1822,
            environment: {
              builder: "coastal_water",
              lightMood: "golden_hour",
              timeOfDay01: 0.28,
            },
            cast: [
              {
                id: "host",
                costumeId: "maritime-parka",
                initialPlacement: { mode: "ground", x: -0.54, z: -0.18, yawDeg: 20 },
              },
            ],
            props: [
              {
                id: "lighthouse",
                source: { type: "catalog", assetId: "coastal-lighthouse" },
                placement: { mode: "ground", x: 0.95, z: -2.15, yawDeg: -16 },
              },
              {
                id: "sailboat",
                source: { type: "catalog", assetId: "wooden-sailboat" },
                placement: { mode: "ground", x: -1.35, z: -2.95, yawDeg: 28 },
              },
            ],
            beats: [
              {
                id: "b01",
                speaker: "actor:host",
                rawScript: "Mehan Studio",
                actions: [{ at: { kind: "sec", sec: 0 }, actorId: "host", clip: "point_camera" }],
                hudOverlays: [
                  {
                    at: { kind: "sec", sec: 0 },
                    durationSec: 3.0,
                    kind: "year_stamp",
                    content: "CORDOUAN · 1822",
                  },
                ],
              },
            ],
            cameraTrack: [
              {
                id: "c1",
                at: { kind: "sec", sec: 0 },
                framing: {
                  kind: "preset",
                  shot: "establishing_wide",
                  subjectId: "host",
                },
              },
            ],
            music: { stemPackId: "storybook-warm-01" },
          };
        }

        if (sid === "pixel-diorama") {
          return {
            schemaVersion: 1,
            episodeSlug: "style-preview",
            storyGenre: "promo",
            canvasFormat: "16:9",
            styleId: sid,
            seed: 12,
            environment: { builder: "diorama_island", lightMood: "golden_hour" },
            cast: [
              {
                id: "host",
                costumeId: "casual-hoodie",
                initialPlacement: { mode: "ground", x: -0.35, z: 0.25, yawDeg: 18 },
              },
            ],
            props: [
              {
                id: "tree",
                source: { type: "catalog", assetId: "oak-tree" },
                placement: { mode: "ground", x: -1.65, z: -1.35, yawDeg: 10 },
              },
              {
                id: "bench",
                source: { type: "catalog", assetId: "wooden-workbench" },
                placement: { mode: "ground", x: 0.8, z: -0.65, yawDeg: -22 },
              },
              {
                id: "medal",
                source: { type: "catalog", assetId: "gold-medal" },
                placement: { mode: "surface", targetId: "bench", align: "center" },
              },
            ],
            beats: [
              {
                id: "b01",
                speaker: "actor:host",
                rawScript: "Mehan Studio",
                actions: [{ at: { kind: "sec", sec: 0 }, actorId: "host", clip: "dramatic_turn" }],
              },
            ],
            cameraTrack: [
              {
                id: "c1",
                at: { kind: "sec", sec: 0 },
                framing: {
                  kind: "manual",
                  position: [1.85, 2.25, 4.3],
                  target: [-0.1, 0.92, -0.4],
                  fovDeg: 36,
                },
              },
            ],
            music: { stemPackId: "storybook-warm-01" },
          };
        }

        return {
          schemaVersion: 1,
          episodeSlug: "style-preview",
          storyGenre: "promo",
          canvasFormat: "16:9",
          styleId: sid,
          seed: 7,
          environment: {
            builder: "interior_room",
            lightMood: sid === "ink-storybook" ? "daylight" : "tense_lab",
          },
          cast: [
            {
              id: "host",
              costumeId: "lab-coat-1940",
              initialPlacement: { mode: "ground", x: -0.52, z: -0.45, yawDeg: 22 },
            },
          ],
          props: [
            {
              id: "bench",
              source: { type: "catalog", assetId: "wooden-workbench" },
              placement: { mode: "ground", x: 0.58, z: -0.9, yawDeg: -16 },
            },
            {
              id: "jar",
              source: { type: "catalog", assetId: "aqua-regia-jar" },
              placement: { mode: "surface", targetId: "bench", align: "center" },
            },
            {
              id: "scope",
              source: { type: "catalog", assetId: "microscope" },
              placement: { mode: "surface", targetId: "bench", align: "right" },
            },
          ],
          beats: [
            {
              id: "b01",
              speaker: "actor:host",
              rawScript: "Mehan Studio",
              actions: [{ at: { kind: "sec", sec: 0 }, actorId: "host", clip: "anxious_glance", lookAtId: "jar" }],
            },
          ],
          cameraTrack: [
            {
              id: "c1",
              at: { kind: "sec", sec: 0 },
              framing: {
                kind: "manual",
                position: [0.25, 1.48, 2.35],
                target: [0.05, 1.16, -0.75],
                fovDeg: 37,
              },
            },
          ],
          music: { stemPackId: "acoustic-tension-01" },
        };
      };

      const results: Record<string, string> = {};
      for (const sid of styleIds) {
        stage.loadEpisode({ scene: makeSceneForStyle(sid), wordMap });
        stage.resize(800, 500);
        stage.renderAt(1.2);
        results[sid] = canvas.toDataURL("image/webp", 0.92);
      }
      stage.dispose();
      return results;
    }, BUILTIN_STYLE_PACKS.map((p) => p.manifest.id));

    const writtenPaths: string[] = [];
    for (const [sid, dataUrl] of Object.entries(previews)) {
      const outPath = path.join(outputDir, `${sid}.webp`);
      writeFileSync(outPath, Buffer.from(dataUrl.split(",")[1]!, "base64"));
      writtenPaths.push(outPath);
    }
    return writtenPaths;
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
