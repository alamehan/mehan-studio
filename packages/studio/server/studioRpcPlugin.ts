import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  closeSync,
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  clearCustomCatalogProps,
  clearCustomMotionClips,
  findCatalogProp,
  registerCustomCatalogProps,
  registerCustomMotionLibraries,
} from "@mehan-studio/assets-core";
import { getRawGlbBytesForAssetSync } from "@mehan-studio/engine";
import {
  alignEpisodeBeats,
  applyFoundryPatch,
  assertVoiceboxModelCommercialSafe,
  autoSnapAuthoringToGround,
  buildFlagshipShowcaseTemplates,
  buildHeroAssetWithScultaSync,
  buildInstantSceneFromPrompt,
  intakeFilmIntent,
  buildMigrationTableFromStrictSpec,
  classifyExternalAiJsonPayload,
  classifyUniversalAiReply,
  type CompiledFoundryBankRecord,
  compileAuthoringToStrictSpec,
  compileDeclarativeFoundryPayloadToBankRecords,
  compileDeclarativeFoundrySpecToBankRecord,
  compileExternalGlbBytesToBankRecord,
  compileSand3dBundleToBankRecord,
  computeSand3dRuntimeAssetId,
  convertSand3dUsdaToGlb,
  DeclarativeFoundrySpecSchema,
  decodeWavToStereo,
  directFilm,
  ensureSand3dVaultAssetBakedAsync,
  extractJsonFromAiReply,
  extractSand3dPackAssetGlbSync,
  extractSand3dPackAssetProxyOnlySync,
  extractSand3dPackRecordGlbSync,
  findSand3dPackEntryByOriginSync,
  formatJointTableForPrompt5,
  getSand3dPackEntryByIdSync,
  getSand3dPackVaultStatsSync,
  type KokoroVoiceId,
  loadWorkspaceAssetBankSync,
  loadWorkspaceMotionBankSync,
  parseMotionLibraryPayload,
  promoteAssetPartToJoint,
  removeEntryFromWorkspaceAssetBankSync,
  removeLibraryFromWorkspaceMotionBankSync,
  resolveAndCompileSand3dAsset,
  resolveAndPinSand3dToBankRecord,
  resolveSceneReferencedSand3dPackEntriesSync,
  runAstGate,
  runMathSafeZoneLinter,
  runRetentionGate,
  SAND3D_VAULT_DOMAINS,
  type Sand3dAttributionRecord,
  type Sand3dDatasetShortId,
  type Sand3dVaultDomainId,
  sanitizeLocalBankAssetId,
  saveEntryToWorkspaceAssetBankSync,
  saveLibraryToWorkspaceMotionBankSync,
  searchSand3dHub,
  pickRelevantSand3dVaultMatch,
  searchSand3dPackVaultSync,
  selectKokoroVoiceForBeat,
  synthesizeDeterministicDraftSpeech,
  synthesizeKokoroNeuralNode,
  validateStrictFoundrySpec,
} from "@mehan-studio/pipeline";
import {
  ActiveContextSchema,
  type AssetAssemblyPolicy,
  ChannelBrandSchema,
  computeSceneSha256,
  type EpisodeWordMap,
  EpisodeWordMapSchema,
  LockedPathError,
  normalizeScenePath,
  patchSceneDocument,
  type PipelineStageId,
  PipelineStageIdSchema,
  SceneConflictError,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type ScenePatchOperation,
  SelectionDocumentSchema,
  StoryBriefV1Schema,
  WorldKitV1Schema,
} from "@mehan-studio/schema";
import { BUILTIN_STYLE_PACKS } from "@mehan-studio/styles";
import { probeAntigravityBridge, triggerAntigravityFilmBuild } from "./agyBridge.js";
import { createTurboNode, type TurboOptions } from "./turboNode.js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));

function resolveStudioAssetDirs(): {
  clientDistDir: string;
  stylePreviewsDir: string;
  showcaseAudioDir: string;
} {
  // 1. Standalone commercial bundle layout (`.mehan-studio/bin/mstudio.mjs` -> `../packages/...`)
  const bundledRoot = path.resolve(serverDir, "..");
  const bundledClient = path.join(bundledRoot, "packages", "studio", "dist", "client");
  if (existsSync(bundledClient)) {
    return {
      clientDistDir: bundledClient,
      stylePreviewsDir: path.join(bundledRoot, "packages", "styles", "previews"),
      showcaseAudioDir: path.join(bundledRoot, "packages", "assets-core", "showcase-audio"),
    };
  }
  // 2. Monorepo / unbundled package layout (`server/*.ts` or `dist/server/*.js`)
  const studioPkgRoot =
    path.basename(serverDir) === "server" && path.basename(path.dirname(serverDir)) === "dist"
      ? path.resolve(serverDir, "..", "..")
      : path.resolve(serverDir, "..");
  const monorepoRoot = path.resolve(studioPkgRoot, "..", "..");
  return {
    clientDistDir: path.join(studioPkgRoot, "dist", "client"),
    stylePreviewsDir: path.join(monorepoRoot, "packages", "styles", "previews"),
    showcaseAudioDir: path.join(monorepoRoot, "packages", "assets-core", "showcase-audio"),
  };
}

function computeLintSummary(
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
  workspaceDir?: string,
) {
  if (workspaceDir) {
    const referencedShardEntries = resolveSceneReferencedSand3dPackEntriesSync(workspaceDir, scene);
    if (referencedShardEntries.length > 0) {
      registerCustomCatalogProps(referencedShardEntries);
    }
  }
  const sp = runMathSafeZoneLinter(scene, wordMap);
  const rt = runRetentionGate(scene, wordMap);
  const allDiags = [...sp.diagnostics, ...rt.diagnostics];
  return {
    ok: sp.ok && rt.ok,
    errorCount: allDiags.filter((d) => d.severity === "error").length,
    warnCount: allDiags.filter((d) => d.severity === "warn").length,
  };
}

const SLUG_RX = /^[a-z0-9-]+$/;
export const STUDIO_SERVER_BUILD_STAMP = "iteration-v3.0";

function resolveSand3dCacheDir(workspaceDir: string): string {
  const dir = path.join(workspaceDir, "custom-library", "sand3d");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function recordSand3dAttribution(
  workspaceDir: string,
  record: Sand3dAttributionRecord,
): void {
  const dir = resolveSand3dCacheDir(workspaceDir);
  const attrPath = path.join(dir, "attribution.json");
  let existing: Sand3dAttributionRecord[] = [];
  if (existsSync(attrPath)) {
    try {
      const parsed = JSON.parse(readFileSync(attrPath, "utf8")) as {
        items?: Sand3dAttributionRecord[];
      };
      if (Array.isArray(parsed.items)) existing = parsed.items;
    } catch {
      existing = [];
    }
  }
  const filtered = existing.filter((x) => x.runtimeAssetId !== record.runtimeAssetId);
  filtered.push(record);
  atomicWriteUtf8Sync(
    attrPath,
    `${JSON.stringify({ schemaVersion: 1, license: "CC-BY-4.0", items: filtered }, null, 2)}\n`,
  );
}

async function prehydrateSceneSand3dPropsOnDisk(
  workspaceDir: string,
  scene: SceneDocumentV1,
): Promise<void> {
  const cacheDir = resolveSand3dCacheDir(workspaceDir);
  const vaultStats = getSand3dPackVaultStatsSync(workspaceDir);
  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  for (const prop of allProps) {
    if (prop.source.type === "catalog" && prop.source.assetId.startsWith("s3d-")) {
      const baked = await ensureSand3dVaultAssetBakedAsync(workspaceDir, {
        assetId: prop.source.assetId,
      });
      if (baked) {
        registerCustomCatalogProps([baked.catalogEntry]);
      }
      continue;
    }
    if (prop.source.type !== "sand3d") continue;
    const runtimeId = computeSand3dRuntimeAssetId(prop.source);
    const glbPath = path.join(cacheDir, `${runtimeId}.glb`);
    if (existsSync(glbPath)) continue;

    if (prop.source.dataset && prop.source.entryId) {
      const bakedOrigin = await ensureSand3dVaultAssetBakedAsync(workspaceDir, {
        dataset: prop.source.dataset,
        entryId: prop.source.entryId,
      });
      if (bakedOrigin) {
        writeFileSync(glbPath, bakedOrigin.glbBytes);
        registerCustomCatalogProps([bakedOrigin.catalogEntry]);
        continue;
      }
    }

    const vaultHit = pickRelevantSand3dVaultMatch(workspaceDir, {
      query: prop.source.query,
      dataset: prop.source.dataset as Sand3dDatasetShortId | undefined,
      stageRole: "prop",
    });
    if (vaultHit) {
      const bakedVault = await ensureSand3dVaultAssetBakedAsync(workspaceDir, {
        assetId: vaultHit.id,
      });
      if (bakedVault) {
        writeFileSync(glbPath, bakedVault.glbBytes);
        registerCustomCatalogProps([bakedVault.catalogEntry]);
        continue;
      }
    }

    // Sovereign Offline Default: never trigger automatic remote HuggingFace downloads during scene hydration;
    // when local `sand3d-vault` is absent, `StageRuntime` renders the bundled cleanroom `fallbackAssetId` in 0ms.
    void vaultStats;
  }
}

export interface UndoMeta {
  cursor: number;
  count: number;
}

export interface RunningStudioServer {
  server: http.Server;
  url: string;
  port: number;
  /** The per-boot key a Turbo client presents (`X-Studio-Token`). Show it only to the owner. */
  pairingKey: string;
  close(): Promise<void>;
}

function safeEpisodeDir(workspaceDir: string, slug: string): string | null {
  if (!SLUG_RX.test(slug)) return null;
  const episodesBase = path.resolve(workspaceDir, "episodes");
  const candidate = path.resolve(episodesBase, slug);
  const rel = path.relative(episodesBase, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return candidate;
}

function readHistoryMeta(epDir: string): UndoMeta {
  const metaPath = path.join(epDir, ".history", "meta.json");
  if (!existsSync(metaPath)) return { cursor: 0, count: 0 };
  try {
    return JSON.parse(readFileSync(metaPath, "utf8")) as UndoMeta;
  } catch {
    return { cursor: 0, count: 0 };
  }
}

function atomicWriteUtf8Sync(targetPath: string, content: string): void {
  const tmpPath = `${targetPath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmpPath, content, "utf8");
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      renameSync(tmpPath, targetPath);
      return;
    } catch (err) {
      lastErr = err;
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
        rmSync(tmpPath, { force: true });
        throw err;
      }
      const waitUntil = Date.now() + 15 * (attempt + 1);
      while (Date.now() < waitUntil) {
        // Brief Windows NTFS rename lock backoff
      }
    }
  }
  rmSync(tmpPath, { force: true });
  throw lastErr;
}

function pushUndoSnapshotAndWriteScene(epDir: string, scene: SceneDocumentV1): UndoMeta {
  const historyDir = path.join(epDir, ".history");
  mkdirSync(historyDir, { recursive: true });
  const prev = readHistoryMeta(epDir);
  const serialized = `${JSON.stringify(scene, null, 2)}\n`;

  // Initialize slot 01 with baseline scene if history was empty
  if (prev.count === 0 && existsSync(path.join(epDir, "scene.json"))) {
    const baselineRaw = readFileSync(path.join(epDir, "scene.json"), "utf8");
    writeFileSync(path.join(historyDir, "01.json"), baselineRaw, "utf8");
    prev.cursor = 1;
    prev.count = 1;
  }

  // Sliding 20-slot history window (100% layout-identical to CLI `saveEpisodeSceneWithHistory`)
  let nextCursor: number;
  if (prev.cursor < 20) {
    nextCursor = prev.cursor + 1;
    const slotFile = `${nextCursor.toString().padStart(2, "0")}.json`;
    writeFileSync(path.join(historyDir, slotFile), serialized, "utf8");
  } else {
    for (let s = 2; s <= 20; s += 1) {
      const srcSlot = path.join(historyDir, `${s.toString().padStart(2, "0")}.json`);
      const dstSlot = path.join(historyDir, `${(s - 1).toString().padStart(2, "0")}.json`);
      if (existsSync(srcSlot)) {
        writeFileSync(dstSlot, readFileSync(srcSlot, "utf8"), "utf8");
      }
    }
    nextCursor = 20;
    writeFileSync(path.join(historyDir, "20.json"), serialized, "utf8");
  }

  const meta: UndoMeta = { cursor: nextCursor, count: nextCursor };
  atomicWriteUtf8Sync(path.join(historyDir, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`);
  atomicWriteUtf8Sync(path.join(epDir, "scene.json"), serialized);
  return meta;
}

function stepUndoRedo(epDir: string, direction: "undo" | "redo"): {
  scene: SceneDocumentV1;
  sha256: string;
  meta: UndoMeta;
} {
  const historyDir = path.join(epDir, ".history");
  const meta = readHistoryMeta(epDir);
  if (meta.count === 0) {
    const current = SceneDocumentV1Schema.parse(
      JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
    );
    return { scene: current, sha256: computeSceneSha256(current), meta };
  }

  const targetCursor =
    direction === "undo"
      ? Math.max(1, meta.cursor - 1)
      : Math.min(meta.count, meta.cursor + 1);
  const slotPath = path.join(historyDir, `${targetCursor.toString().padStart(2, "0")}.json`);
  if (!existsSync(slotPath)) {
    throw new Error(`Missing history slot ${targetCursor}`);
  }

  const restored = SceneDocumentV1Schema.parse(JSON.parse(readFileSync(slotPath, "utf8")));
  const serialized = `${JSON.stringify(restored, null, 2)}\n`;
  atomicWriteUtf8Sync(path.join(epDir, "scene.json"), serialized);

  const nextMeta: UndoMeta = { cursor: targetCursor, count: meta.count };
  atomicWriteUtf8Sync(
    path.join(historyDir, "meta.json"),
    `${JSON.stringify(nextMeta, null, 2)}\n`,
  );

  return {
    scene: restored,
    sha256: computeSceneSha256(restored),
    meta: nextMeta,
  };
}

function resolveBeatAudioForStudio(
  epDir: string,
  beat: SceneDocumentV1["beats"][number],
  showcaseAudioDir?: string,
  slug?: string,
) {
  if (beat.recordedAudioPath) {
    const audioPath = path.resolve(epDir, beat.recordedAudioPath);
    if (audioPath.startsWith(epDir + path.sep) && existsSync(audioPath) && audioPath.endsWith(".wav")) {
      return decodeWavToStereo(readFileSync(audioPath));
    }
  }
  const implicitPath = path.join(epDir, "audio", `${beat.id}.wav`);
  if (existsSync(implicitPath)) {
    return decodeWavToStereo(readFileSync(implicitPath));
  }
  if (showcaseAudioDir && slug) {
    const fallbackShowcase = path.join(showcaseAudioDir, slug, `${beat.id}.wav`);
    if (existsSync(fallbackShowcase)) {
      return decodeWavToStereo(readFileSync(fallbackShowcase));
    }
  }
  return synthesizeDeterministicDraftSpeech({ rawScript: beat.rawScript });
}

async function synthesizeEpisodeHumanVoices(
  epDir: string,
  scene: SceneDocumentV1,
  options?: {
    onlyBeatIds?: ReadonlySet<string>;
    voiceOverride?: KokoroVoiceId;
  },
): Promise<{ scene: SceneDocumentV1; engineUsed: "kokoro-82m-onnx" | "draft-fallback" }> {
  const audioDir = path.join(epDir, "audio");
  mkdirSync(audioDir, { recursive: true });
  let lastEngine: "kokoro-82m-onnx" | "draft-fallback" = "kokoro-82m-onnx";

  const nextBeats = [...scene.beats];
  for (let i = 0; i < nextBeats.length; i += 1) {
    const beat = nextBeats[i]!;
    if (options?.onlyBeatIds && !options.onlyBeatIds.has(beat.id)) {
      continue;
    }
    const voiceId = options?.voiceOverride ?? selectKokoroVoiceForBeat(scene, beat, i);
    const synth = await synthesizeKokoroNeuralNode({
      rawScript: beat.rawScript,
      lang: scene.episodeLang,
      voiceId,
      speed: scene.speechSpeed,
    });
    lastEngine = synth.engineUsed;
    const relWav = `audio/${beat.id}.wav`;
    writeFileSync(path.join(epDir, relWav), synth.wavBytes);
    nextBeats[i] = {
      ...beat,
      recordedAudioPath: relWav,
    };
  }

  return {
    scene: SceneDocumentV1Schema.parse({
      ...scene,
      beats: nextBeats,
    }),
    engineUsed: lastEngine,
  };
}

function readValueAtSegments(root: unknown, segments: readonly string[]): unknown {
  let cur: unknown = root;
  for (const seg of segments) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = Array.isArray(cur) ? cur[Number(seg)] : (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

function ensureWordMapForEpisode(
  epDir: string,
  scene: SceneDocumentV1,
  forceRealign = false,
): EpisodeWordMap {
  const wmPath = path.join(epDir, "word-map.json");
  if (!forceRealign && existsSync(wmPath)) {
    return EpisodeWordMapSchema.parse(JSON.parse(readFileSync(wmPath, "utf8")));
  }
  const beatAudios = new Map(
    scene.beats.map((b) => [b.id, resolveBeatAudioForStudio(epDir, b)]),
  );
  const aligned = alignEpisodeBeats({ scene, beatAudios });
  writeFileSync(wmPath, `${JSON.stringify(aligned.wordMap, null, 2)}\n`, "utf8");
  writeFileSync(path.join(epDir, "word-digest.txt"), aligned.wordDigestText, "utf8");
  return aligned.wordMap;
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (c: Buffer) => {
      total += c.byteLength;
      if (total > 12 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function readRawBody(req: http.IncomingMessage, maxBytes = 12 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (c: Buffer) => {
      total += c.byteLength;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("Binary chunk body exceeded maximum size."));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function contentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".woff2":
      return "font/woff2";
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    case ".wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

/**
 * Starts the local `127.0.0.1` Studio server enforcing:
 * - COOP/COEP headers for WebGPU/SharedArrayBuffer Phonon workers
 * - Cryptographic `X-Studio-Token` CSRF validation + `Origin` host lock (`HTTP 403`)
 * - Strict slug/path-traversal firewall (`HTTP 403`)
 * - `baseSha256` optimistic concurrency (`HTTP 409 Conflict`)
 * - Persisted `.history/meta.json` + `01..20.json` Undo/Redo ring across server restarts
 * - Same-origin `/__studio/api/voicebox/*` proxy with `CC-BY-NC` commercial blocker
 */
function resolveEffectiveStudioWorkspace(rawWorkspaceDir: string): string {
  const abs = path.resolve(rawWorkspaceDir);
  const directEpisodes = path.join(abs, "episodes");
  if (
    existsSync(directEpisodes) &&
    readdirSync(directEpisodes, { withFileTypes: true }).some(
      (d) => d.isDirectory() && existsSync(path.join(directEpisodes, d.name, "scene.json")),
    )
  ) {
    return abs;
  }

  const monorepoStarter = path.join(abs, "templates", "starter-workspace");
  if (
    existsSync(path.join(abs, "pnpm-workspace.yaml")) &&
    existsSync(path.join(monorepoStarter, "episodes"))
  ) {
    const devSandbox = path.join(abs, ".ops", "studio-dev-workspace");
    mkdirSync(path.join(devSandbox, "episodes"), { recursive: true });
    if (
      !existsSync(path.join(devSandbox, "channel-brand.json")) &&
      existsSync(path.join(monorepoStarter, "channel-brand.json"))
    ) {
      cpSync(
        path.join(monorepoStarter, "channel-brand.json"),
        path.join(devSandbox, "channel-brand.json"),
      );
    }
    const rootBankDir = path.join(abs, "custom-library", "asset-bank");
    if (existsSync(path.join(rootBankDir, "bank-manifest.json"))) {
      const rootBank = loadWorkspaceAssetBankSync(abs);
      for (let i = rootBank.manifest.entries.length - 1; i >= 0; i -= 1) {
        const entry = rootBank.manifest.entries[i]!;
        const glbBytes = rootBank.glbBytesById.get(entry.catalogEntry.id);
        if (glbBytes) {
          saveEntryToWorkspaceAssetBankSync(
            devSandbox,
            entry,
            glbBytes,
            rootBank.authoringSpecsById.get(entry.catalogEntry.id),
          );
        }
      }
    }
    const rootMotionBankDir = path.join(abs, "custom-library", "motion-bank");
    if (existsSync(path.join(rootMotionBankDir, "motion-manifest.json"))) {
      const rootMotionBank = loadWorkspaceMotionBankSync(abs);
      for (let i = rootMotionBank.libraries.length - 1; i >= 0; i -= 1) {
        saveLibraryToWorkspaceMotionBankSync(devSandbox, rootMotionBank.libraries[i]!);
      }
    }
    for (const epEntry of readdirSync(path.join(monorepoStarter, "episodes"), {
      withFileTypes: true,
    })) {
      if (!epEntry.isDirectory()) continue;
      const srcEp = path.join(monorepoStarter, "episodes", epEntry.name);
      const dstEp = path.join(devSandbox, "episodes", epEntry.name);
      if (!existsSync(dstEp)) {
        cpSync(srcEp, dstEp, { recursive: true });
      } else {
        // Sync missing pre-baked showcase `.wav` files & backfill `recordedAudioPath` on existing dev sandboxes
        const srcAudioDir = path.join(srcEp, "audio");
        const dstAudioDir = path.join(dstEp, "audio");
        if (existsSync(srcAudioDir)) {
          mkdirSync(dstAudioDir, { recursive: true });
          for (const af of readdirSync(srcAudioDir)) {
            if (!existsSync(path.join(dstAudioDir, af))) {
              cpSync(path.join(srcAudioDir, af), path.join(dstAudioDir, af));
            }
          }
        }
        const dstScenePath = path.join(dstEp, "scene.json");
        const srcScenePath = path.join(srcEp, "scene.json");
        if (existsSync(dstScenePath) && existsSync(srcScenePath)) {
          try {
            const dstScene = SceneDocumentV1Schema.parse(
              JSON.parse(readFileSync(dstScenePath, "utf8")),
            );
            const hist = readHistoryMeta(dstEp);
            if (hist.count <= 1 && dstScene.userLockedPaths.length === 0) {
              cpSync(srcScenePath, dstScenePath);
              for (const extra of ["word-map.json", "word-digest.txt"]) {
                if (existsSync(path.join(srcEp, extra))) {
                  cpSync(path.join(srcEp, extra), path.join(dstEp, extra));
                }
              }
            } else {
              let patchedMissingWavRef = false;
              const nextBeats = dstScene.beats.map((b) => {
                if (!b.recordedAudioPath && existsSync(path.join(dstAudioDir, `${b.id}.wav`))) {
                  patchedMissingWavRef = true;
                  return { ...b, recordedAudioPath: `audio/${b.id}.wav` };
                }
                return b;
              });
              if (patchedMissingWavRef) {
                atomicWriteUtf8Sync(
                  dstScenePath,
                  `${JSON.stringify({ ...dstScene, beats: nextBeats }, null, 2)}\n`,
                );
              }
            }
          } catch {
            // Leave custom edited scene intact if schema parse differed
          }
        }
      }
    }
    return devSandbox;
  }

  const { showcaseAudioDir } = resolveStudioAssetDirs();
  const hasPrebakedShowcase = existsSync(showcaseAudioDir);
  mkdirSync(directEpisodes, { recursive: true });
  for (const tpl of buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: hasPrebakedShowcase })) {
    const epDir = path.join(directEpisodes, tpl.slug);
    mkdirSync(epDir, { recursive: true });
    if (hasPrebakedShowcase && existsSync(path.join(showcaseAudioDir, tpl.slug))) {
      const dstAudio = path.join(epDir, "audio");
      mkdirSync(dstAudio, { recursive: true });
      cpSync(path.join(showcaseAudioDir, tpl.slug), dstAudio, { recursive: true });
    }
    writeFileSync(path.join(epDir, "script.md"), tpl.scriptMd, "utf8");
    writeFileSync(path.join(epDir, "scene.json"), `${JSON.stringify(tpl.scene, null, 2)}\n`, "utf8");
  }
  return abs;
}

export async function startStudioServer(options: {
  workspaceDir: string;
  port?: number;
  voiceboxUpstreamUrl?: string;
  /** Turbo mode: lets the web app (on an allowed origin) hand renders to this node. */
  turbo?: TurboOptions;
}): Promise<RunningStudioServer> {
  const workspaceDir = resolveEffectiveStudioWorkspace(options.workspaceDir);
  const voiceboxBase = options.voiceboxUpstreamUrl ?? "http://127.0.0.1:8123";
  const csrfSecret = randomBytes(32).toString("hex");
  const csrfBuf = Buffer.from(csrfSecret, "utf8");
  const { clientDistDir, stylePreviewsDir, showcaseAudioDir } = resolveStudioAssetDirs();

  const turboNode = options.turbo ? createTurboNode(workspaceDir, options.turbo) : null;
  /** Responses to a paired Turbo client (CORS for its exact origin, readable cross-origin). */
  const turboResponses = new WeakSet<http.ServerResponse>();
  const setCommonHeaders = (res: http.ServerResponse) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    res.setHeader("Cross-Origin-Resource-Policy", turboResponses.has(res) ? "cross-origin" : "same-origin");
  };

  const sendJson = (res: http.ServerResponse, status: number, body: unknown) => {
    setCommonHeaders(res);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  let boundPort = options.port ?? 4321;
  const activeBrowserRenderStreams = new Map<
    string,
    { fd: number; partPath: string; finalPath: string; maxEnd: number }
  >();
  const completedBrowserRenderDownloads = new Map<string, string>();
  const renderExportsDir = path.join(workspaceDir, ".cache", "browser-exports");

  const verifyMutatingSecurity = (req: http.IncomingMessage): string | null => {
    const origin = req.headers.origin;
    if (origin) {
      const allowedA = `http://127.0.0.1:${boundPort}`;
      const allowedB = `http://localhost:${boundPort}`;
      if (origin !== allowedA && origin !== allowedB && !turboNode?.originOf(req)) {
        return `Forbidden foreign Origin '${origin}'.`;
      }
    }

    const tokenHeader = req.headers["x-studio-token"];
    if (typeof tokenHeader !== "string" || tokenHeader.length !== csrfSecret.length) {
      return "Missing or invalid X-Studio-Token CSRF header.";
    }
    const providedBuf = Buffer.from(tokenHeader, "utf8");
    if (!timingSafeEqual(providedBuf, csrfBuf)) {
      return "CSRF token mismatch.";
    }
    return null;
  };

  const server = http.createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort}`);
      const pathname = parsedUrl.pathname;

      // 0. Turbo: a paired web app (allowed origin) may use the Turbo routes only, with the key.
      if (turboNode) {
        const turboOrigin = turboNode.originOf(req);
        if (turboOrigin) {
          turboResponses.add(res);
          turboNode.applyCors(req, res, turboOrigin);
          if (req.method === "OPTIONS") {
            setCommonHeaders(res);
            res.writeHead(204);
            res.end();
            return;
          }
          if (!pathname.startsWith("/__studio/api/turbo/")) {
            return sendJson(res, 403, { error: "A paired site may only use Turbo routes." });
          }
        }
        if (pathname.startsWith("/__studio/api/turbo/")) {
          const secErr = verifyMutatingSecurity(req);
          if (secErr) return sendJson(res, 403, { error: secErr });
          if (await turboNode.handle(req, res, pathname, parsedUrl, sendJson)) return;
        }
      }

      // 1. Same-Origin Voicebox Proxy (`/__studio/api/voicebox/*`)
      if (pathname.startsWith("/__studio/api/voicebox/")) {
        if (req.method !== "GET" && req.method !== "HEAD") {
          const secErr = verifyMutatingSecurity(req);
          if (secErr) return sendJson(res, 403, { error: secErr });
        }
        const subPath = pathname.slice("/__studio/api/voicebox".length) || "/";
        let bodyBuf: Buffer | undefined;
        if (req.method === "POST" || req.method === "PUT") {
          const jsonBody = await readJsonBody(req);
          if (typeof jsonBody.model === "string") {
            try {
              assertVoiceboxModelCommercialSafe(jsonBody.model);
            } catch (err) {
              return sendJson(res, 403, {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          bodyBuf = Buffer.from(JSON.stringify(jsonBody), "utf8");
        }
        try {
          const upstreamResp = await fetch(`${voiceboxBase}${subPath}`, {
            method: req.method,
            headers: { "Content-Type": "application/json" },
            body: bodyBuf as unknown as BodyInit | undefined,
          });
          const text = await upstreamResp.text();
          setCommonHeaders(res);
          res.writeHead(upstreamResp.status, { "Content-Type": "application/json; charset=utf-8" });
          res.end(text);
        } catch {
          sendJson(res, 503, { status: "offline", message: "Local Voicebox server not running." });
        }
        return;
      }

      // 2. Studio JSON RPC Endpoints (`/__studio/api/*`)
      if (pathname.startsWith("/__studio/api/")) {
        if (req.method !== "GET") {
          const secErr = verifyMutatingSecurity(req);
          if (secErr) return sendJson(res, 403, { error: secErr });
        }

        if (req.method === "GET" && pathname === "/__studio/api/episode-audio") {
          const slug = parsedUrl.searchParams.get("slug") ?? "";
          const relFile = parsedUrl.searchParams.get("file") ?? "";
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir || !/^audio\/[a-z0-9-]+\.wav$/.test(relFile)) {
            return sendJson(res, 403, { error: "Forbidden audio path." });
          }
          const absAudio = path.resolve(epDir, relFile);
          if (!absAudio.startsWith(epDir + path.sep)) {
            return sendJson(res, 403, { error: "Audio path traversal rejected." });
          }
          const beatFileName = path.basename(relFile);
          const fallbackShowcase = path.join(showcaseAudioDir, slug, beatFileName);
          const chosenPath = existsSync(absAudio)
            ? absAudio
            : existsSync(fallbackShowcase)
              ? fallbackShowcase
              : null;
          if (!chosenPath) {
            return sendJson(res, 404, { error: "Audio file not found." });
          }
          setCommonHeaders(res);
          res.writeHead(200, {
            "Content-Type": "audio/wav",
            "Cache-Control": "no-store",
          });
          res.end(readFileSync(chosenPath));
          return;
        }

        if (req.method === "GET" && pathname === "/__studio/api/state") {
          const episodesDir = path.join(workspaceDir, "episodes");
          const slugs = existsSync(episodesDir)
            ? readdirSync(episodesDir, { withFileTypes: true })
                .filter((d) => d.isDirectory() && existsSync(path.join(episodesDir, d.name, "scene.json")))
                .map((d) => d.name)
                .sort((a, b) => {
                  if (a === "alamehan-midnight-spark") return -1;
                  if (b === "alamehan-midnight-spark") return 1;
                  if (a === "alamehan-sand-locomotive") return -1;
                  if (b === "alamehan-sand-locomotive") return 1;
                  return a.localeCompare(b);
                })
            : [];

          const requestedSlug = parsedUrl.searchParams.get("slug") ?? slugs[0] ?? "";
          if (requestedSlug && !safeEpisodeDir(workspaceDir, requestedSlug)) {
            return sendJson(res, 403, { error: "Path traversal rejected." });
          }

          const localBank = loadWorkspaceAssetBankSync(workspaceDir);
          registerCustomCatalogProps(localBank.manifest.entries.map((e) => e.catalogEntry));

          let activeScene: SceneDocumentV1 | null = null;
          let activeSha256 = "";
          let wordMap: EpisodeWordMap | null = null;
          let historyMeta: UndoMeta = { cursor: 0, count: 0 };
          let lintSummary = { ok: true, errorCount: 0, warnCount: 0 };

          if (requestedSlug && slugs.includes(requestedSlug)) {
            const epDir = safeEpisodeDir(workspaceDir, requestedSlug)!;
            activeScene = SceneDocumentV1Schema.parse(
              JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
            );

            // Auto-heal any beat missing real `.wav` voice on disk (copy showcase WAV or synthesize Kokoro-82M)
            const missingSynthBeatIds = new Set<string>();
            let backfilledFromShowcase = false;
            const healedBeats = activeScene.beats.map((b) => {
              if (!b.rawScript.trim()) return b;
              const rel = b.recordedAudioPath || `audio/${b.id}.wav`;
              const abs = path.resolve(epDir, rel);
              if (abs.startsWith(epDir + path.sep) && existsSync(abs)) {
                if (!b.recordedAudioPath) {
                  backfilledFromShowcase = true;
                  return { ...b, recordedAudioPath: rel };
                }
                return b;
              }
              const showcaseWav = path.join(showcaseAudioDir, requestedSlug, `${b.id}.wav`);
              if (existsSync(showcaseWav)) {
                mkdirSync(path.join(epDir, "audio"), { recursive: true });
                cpSync(showcaseWav, path.join(epDir, "audio", `${b.id}.wav`));
                backfilledFromShowcase = true;
                return { ...b, recordedAudioPath: `audio/${b.id}.wav` };
              }
              missingSynthBeatIds.add(b.id);
              return b;
            });

            if (backfilledFromShowcase) {
              activeScene = SceneDocumentV1Schema.parse({ ...activeScene, beats: healedBeats });
              atomicWriteUtf8Sync(
                path.join(epDir, "scene.json"),
                `${JSON.stringify(activeScene, null, 2)}\n`,
              );
            }
            if (missingSynthBeatIds.size > 0) {
              activeScene = (
                await synthesizeEpisodeHumanVoices(epDir, activeScene, {
                  onlyBeatIds: missingSynthBeatIds,
                })
              ).scene;
              atomicWriteUtf8Sync(
                path.join(epDir, "scene.json"),
                `${JSON.stringify(activeScene, null, 2)}\n`,
              );
            }

            // Seed initial history slot 01 on first load if missing
            if (readHistoryMeta(epDir).count === 0) {
              const historyDir = path.join(epDir, ".history");
              mkdirSync(historyDir, { recursive: true });
              writeFileSync(
                path.join(historyDir, "01.json"),
                `${JSON.stringify(activeScene, null, 2)}\n`,
                "utf8",
              );
              writeFileSync(
                path.join(historyDir, "meta.json"),
                `${JSON.stringify({ cursor: 1, count: 1 }, null, 2)}\n`,
                "utf8",
              );
            }
            activeSha256 = computeSceneSha256(activeScene);
            wordMap = ensureWordMapForEpisode(
              epDir,
              activeScene,
              missingSynthBeatIds.size > 0,
            );
            historyMeta = readHistoryMeta(epDir);

            lintSummary = computeLintSummary(activeScene, wordMap, workspaceDir);
          }

          const channelBrandPath = path.join(workspaceDir, "channel-brand.json");
          const channelBrand = existsSync(channelBrandPath)
            ? ChannelBrandSchema.parse(JSON.parse(readFileSync(channelBrandPath, "utf8")))
            : ChannelBrandSchema.parse({ schemaVersion: 1, channelName: "Mehan Studio" });

          const agyStatus = await probeAntigravityBridge(workspaceDir);
          const sand3dPackStats = getSand3dPackVaultStatsSync(workspaceDir);
          const motionBank = loadWorkspaceMotionBankSync(workspaceDir);
          clearCustomMotionClips();
          registerCustomMotionLibraries(motionBank.libraries);
          const scenePackCatalogProps = activeScene
            ? resolveSceneReferencedSand3dPackEntriesSync(workspaceDir, activeScene)
            : [];

          return sendJson(res, 200, {
            serverBuildStamp: STUDIO_SERVER_BUILD_STAMP,
            episodes: slugs,
            activeSlug: requestedSlug,
            scene: activeScene,
            baseSha256: activeSha256,
            wordMap,
            historyMeta,
            lintSummary,
            channelBrand,
            localAssetBank: localBank.manifest.entries,
            customMotionLibraries: motionBank.libraries,
            sand3dPackStats,
            scenePackCatalogProps,
            stylePacks: BUILTIN_STYLE_PACKS.map((p) => ({
              ...p.manifest,
              previewUrl: `/__studio/previews/${p.manifest.id}.webp`,
            })),
            agyStatus,
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/scene/patch") {
          const body = await readJsonBody(req);
          const rawSlug = String(body.slug ?? "");
          const epDir = safeEpisodeDir(workspaceDir, rawSlug);
          if (!epDir || !existsSync(path.join(epDir, "scene.json"))) {
            return sendJson(res, 403, { error: "Invalid or forbidden episode slug." });
          }

          const current = SceneDocumentV1Schema.parse(
            JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
          );

          try {
            const ops = (body.operations as ScenePatchOperation[]) ?? [];
            const patched = patchSceneDocument(current, ops, {
              baseSha256: typeof body.baseSha256 === "string" ? body.baseSha256 : undefined,
              unlock: Boolean(body.unlock),
            });
            const touchesTiming = ops.some(
              (op) =>
                op.path === "beats" ||
                op.path === "durationMode" ||
                /^beats\.\d+\.(rawScript|recordedAudioPath|fallbackDurationSec|speaker)$/.test(
                  op.path,
                ),
            );
            const editedBeatIds = new Set<string>();
            for (const op of ops) {
              if (op.path === "beats") {
                for (const b of patched.document.beats) {
                  const prevBeat = current.beats.find((cb) => cb.id === b.id);
                  const hasDiskAudio =
                    (Boolean(b.recordedAudioPath) &&
                      existsSync(path.join(epDir, b.recordedAudioPath!))) ||
                    existsSync(path.join(epDir, "audio", `${b.id}.wav`)) ||
                    existsSync(path.join(showcaseAudioDir, rawSlug, `${b.id}.wav`));
                  if (!prevBeat || prevBeat.rawScript !== b.rawScript || !hasDiskAudio) {
                    editedBeatIds.add(b.id);
                  }
                }
              } else {
                const m = /^beats\.(\d+)\.rawScript$/.exec(op.path);
                if (m) {
                  const b = patched.document.beats[Number(m[1])];
                  if (b) editedBeatIds.add(b.id);
                }
              }
            }

            const finalDoc =
              editedBeatIds.size > 0
                ? (await synthesizeEpisodeHumanVoices(epDir, patched.document, {
                    onlyBeatIds: editedBeatIds,
                  })).scene
                : patched.document;
            const historyMeta = pushUndoSnapshotAndWriteScene(epDir, finalDoc);
            const wordMap = ensureWordMapForEpisode(
              epDir,
              finalDoc,
              touchesTiming || editedBeatIds.size > 0,
            );
            return sendJson(res, 200, {
              scene: finalDoc,
              baseSha256: computeSceneSha256(finalDoc),
              historyMeta,
              wordMap,
              lintSummary: computeLintSummary(finalDoc, wordMap, workspaceDir),
            });
          } catch (err) {
            if (err instanceof SceneConflictError) {
              return sendJson(res, 409, {
                error: err.message,
                expectedSha256: err.expectedSha256,
                actualSha256: err.actualSha256,
              });
            }
            if (err instanceof LockedPathError) {
              return sendJson(res, 409, { error: err.message, lockedPath: err.lockedPath });
            }
            return sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
          }
        }

        if (
          req.method === "POST" &&
          (pathname === "/__studio/api/scene/undo" || pathname === "/__studio/api/scene/redo")
        ) {
          const body = await readJsonBody(req);
          const epDir = safeEpisodeDir(workspaceDir, String(body.slug ?? ""));
          if (!epDir || !existsSync(path.join(epDir, "scene.json"))) {
            return sendJson(res, 403, { error: "Invalid or forbidden episode slug." });
          }
          const prevBeatsSig = JSON.stringify(
            (JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")) as SceneDocumentV1).beats?.map(
              (b) => [b.id, b.rawScript, b.recordedAudioPath, b.fallbackDurationSec],
            ),
          );
          const dir = pathname.endsWith("/undo") ? "undo" : "redo";
          const out = stepUndoRedo(epDir, dir);
          const nextBeatsSig = JSON.stringify(
            out.scene.beats.map((b) => [b.id, b.rawScript, b.recordedAudioPath, b.fallbackDurationSec]),
          );
          const wordMap = ensureWordMapForEpisode(epDir, out.scene, prevBeatsSig !== nextBeatsSig);
          return sendJson(res, 200, {
            scene: out.scene,
            baseSha256: out.sha256,
            historyMeta: out.meta,
            wordMap,
            lintSummary: computeLintSummary(out.scene, wordMap, workspaceDir),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/scene/replace") {
          const body = await readJsonBody(req);
          const epDir = safeEpisodeDir(workspaceDir, String(body.slug ?? ""));
          if (!epDir || !existsSync(path.join(epDir, "scene.json"))) {
            return sendJson(res, 403, { error: "Invalid or forbidden episode slug." });
          }
          const current = SceneDocumentV1Schema.parse(
            JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
          );
          const currentSha = computeSceneSha256(current);
          if (typeof body.baseSha256 === "string" && body.baseSha256 !== currentSha) {
            return sendJson(res, 409, { error: "Stale baseSha256 conflict." });
          }
          const nextDoc = SceneDocumentV1Schema.parse(body.scene);

          // Server-side `userLockedPaths` protection unless explicit `unlock: true` is passed
          if (!body.unlock && current.userLockedPaths.length > 0) {
            for (const locked of current.userLockedPaths) {
              const segs = normalizeScenePath(locked);
              const beforeVal = readValueAtSegments(current, segs);
              const afterVal = readValueAtSegments(nextDoc, segs);
              if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
                return sendJson(res, 409, {
                  error: `Refusing to overwrite user-locked path '${locked}'.`,
                  lockedPath: locked,
                });
              }
            }
          }

          // Re-synthesize neural voice for any salvaged beat whose script changed
          const rawReplaceSlug = String(body.slug ?? "");
          const changedBeatIds = new Set<string>();
          for (const nb of nextDoc.beats) {
            const prevBeat = current.beats.find((cb) => cb.id === nb.id);
            const hasDiskAudio =
              (Boolean(nb.recordedAudioPath) &&
                existsSync(path.join(epDir, nb.recordedAudioPath!))) ||
              existsSync(path.join(epDir, "audio", `${nb.id}.wav`)) ||
              existsSync(path.join(showcaseAudioDir, rawReplaceSlug, `${nb.id}.wav`));
            if (!prevBeat || prevBeat.rawScript !== nb.rawScript || !hasDiskAudio) {
              changedBeatIds.add(nb.id);
            }
          }
          const voicedNextDoc =
            changedBeatIds.size > 0
              ? (await synthesizeEpisodeHumanVoices(epDir, nextDoc, {
                  onlyBeatIds: changedBeatIds,
                })).scene
              : nextDoc;
          if (voicedNextDoc.assetPolicy !== "local_only") {
            await prehydrateSceneSand3dPropsOnDisk(workspaceDir, voicedNextDoc);
          }

          const historyMeta = pushUndoSnapshotAndWriteScene(epDir, voicedNextDoc);
          const wordMap = ensureWordMapForEpisode(epDir, voicedNextDoc, true);

          return sendJson(res, 200, {
            scene: voicedNextDoc,
            baseSha256: computeSceneSha256(voicedNextDoc),
            historyMeta,
            wordMap,
            lintSummary: computeLintSummary(voicedNextDoc, wordMap, workspaceDir),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/selection") {
          const body = await readJsonBody(req);
          const epDir = safeEpisodeDir(workspaceDir, String(body.episodeSlug ?? ""));
          if (!epDir) return sendJson(res, 403, { error: "Forbidden episode slug." });
          const doc = SelectionDocumentSchema.parse(body);
          writeFileSync(path.join(epDir, "selection.json"), `${JSON.stringify(doc, null, 2)}\n`, "utf8");
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === "POST" && pathname === "/__studio/api/active-context") {
          const body = await readJsonBody(req);
          const epDir = safeEpisodeDir(workspaceDir, String(body.episodeSlug ?? ""));
          if (!epDir) return sendJson(res, 403, { error: "Forbidden episode slug." });
          const ctx = ActiveContextSchema.parse(body);
          writeFileSync(
            path.join(epDir, ".active-context.json"),
            `${JSON.stringify(ctx, null, 2)}\n`,
            "utf8",
          );
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === "POST" && pathname === "/__studio/api/compile-custom") {
          const body = await readJsonBody(req);
          const relPath = String(body.modulePath ?? "");
          if (relPath.includes("..") || path.isAbsolute(relPath)) {
            return sendJson(res, 403, { error: "Path traversal rejected." });
          }
          const sourceCode = String(body.sourceCode ?? "");
          const ast = runAstGate(sourceCode, relPath);
          if (!ast.ok) {
            return sendJson(res, 400, { ok: false, diagnostics: ast.diagnostics });
          }
          const esbuildMod = await import("esbuild");
          const compiled = await esbuildMod.transform(sourceCode, {
            loader: "ts",
            format: "esm",
            target: "es2022",
          });
          return sendJson(res, 200, { ok: true, code: compiled.code });
        }

        if (req.method === "POST" && pathname === "/__studio/api/channel-brand") {
          const body = await readJsonBody(req);
          const validated = ChannelBrandSchema.parse(body);
          writeFileSync(
            path.join(workspaceDir, "channel-brand.json"),
            `${JSON.stringify(validated, null, 2)}\n`,
            "utf8",
          );
          return sendJson(res, 200, { ok: true, channelBrand: validated });
        }

        if (req.method === "POST" && pathname === "/__studio/api/episode/create") {
          const body = await readJsonBody(req);
          const rawSlug = String(body.slug ?? "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, "-")
            .replace(/^-+|-+$/g, "");
          const slug = rawSlug || `film-${Date.now().toString(36)}`;
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir) return sendJson(res, 403, { error: "Forbidden episode slug." });

          mkdirSync(epDir, { recursive: true });
          const prompt = String(body.prompt ?? "A 60fps 3D short story about a breakthrough experiment.");
          const preferredStyleId =
            typeof body.styleId === "string" && body.styleId.length > 0 ? body.styleId : undefined;
          const requestedFormat: "9:16" | "16:9" | "1:1" | undefined =
            body.canvasFormat === "9:16" || body.canvasFormat === "16:9" || body.canvasFormat === "1:1"
              ? body.canvasFormat
              : undefined;
          const durationTarget: "test8s" | "short15s" | "standard" | "full60s" | undefined =
            body.durationTarget === "test8s" ||
            body.durationTarget === "short15s" ||
            body.durationTarget === "standard" ||
            body.durationTarget === "full60s"
              ? body.durationTarget
              : undefined;
          const requestedAssetPolicy: AssetAssemblyPolicy | undefined =
            body.assetPolicy === "local_only" ||
            body.assetPolicy === "smart_hybrid" ||
            body.assetPolicy === "custom_code"
              ? body.assetPolicy
              : undefined;
          const requestedCastMode: "alamehan" | "stickman" | "mannequin" | "object_only" | undefined =
            body.castMode === "alamehan" ||
            body.castMode === "stickman" ||
            body.castMode === "mannequin" ||
            body.castMode === "object_only"
              ? body.castMode
              : "alamehan";
          const requestedEpisodeLang: "en" | "id" | undefined =
            body.episodeLang === "en" || body.episodeLang === "id" ? body.episodeLang : undefined;
          const validMoods = new Set([
            "daylight",
            "golden_hour",
            "studio_bright",
            "tense_lab",
            "practical_night",
            "overcast_storm",
            "dusk",
            "foggy_blue",
            "ember",
          ]);
          const requestedLightMood =
            typeof body.lightMood === "string" && validMoods.has(body.lightMood)
              ? (body.lightMood as SceneDocumentV1["environment"]["lightMood"])
              : undefined;
          const requestedCaptionStyle: SceneDocumentV1["captionStyle"] | undefined =
            body.captionStyle === "auto" ||
            body.captionStyle === "cinema_clean" ||
            body.captionStyle === "karaoke_pill" ||
            body.captionStyle === "none"
              ? body.captionStyle
              : undefined;
          const localBank = loadWorkspaceAssetBankSync(workspaceDir);
          registerCustomCatalogProps(localBank.manifest.entries.map((e) => e.catalogEntry));

          const channelBrandPath = path.join(workspaceDir, "channel-brand.json");
          const defaultPolicy: AssetAssemblyPolicy = existsSync(channelBrandPath)
            ? (ChannelBrandSchema.parse(JSON.parse(readFileSync(channelBrandPath, "utf8")))
                .defaultAssetPolicy ?? "smart_hybrid")
            : "smart_hybrid";
          const effectivePolicy = requestedAssetPolicy ?? defaultPolicy;

          const shardMatchedCatalog = searchSand3dPackVaultSync(workspaceDir, {
            query: prompt,
            stageRole: "prop",
            limit: 32,
          }).items;
          if (shardMatchedCatalog.length > 0) {
            registerCustomCatalogProps(shardMatchedCatalog);
          }

          const baseBuilt = buildInstantSceneFromPrompt({
            episodeSlug: slug,
            prompt,
            preferredStyleId,
            assetPolicy: effectivePolicy,
            extraLocalCatalogProps: [
              ...localBank.manifest.entries.map((e) => e.catalogEntry),
              ...shardMatchedCatalog,
            ],
            durationTarget,
            castMode: requestedCastMode,
            episodeLang: requestedEpisodeLang,
            canvasFormat: requestedFormat,
            lightMood: requestedLightMood,
            captionStyle: requestedCaptionStyle,
            multiScene: typeof body.multiScene === "boolean" ? body.multiScene : undefined,
          });
          const rawScene = requestedFormat
            ? { ...baseBuilt, canvasFormat: requestedFormat }
            : baseBuilt;
          const { scene: newScene } = await synthesizeEpisodeHumanVoices(epDir, rawScene);
          await prehydrateSceneSand3dPropsOnDisk(workspaceDir, newScene);
          atomicWriteUtf8Sync(path.join(epDir, "scene.json"), `${JSON.stringify(newScene, null, 2)}\n`);
          const histDir = path.join(epDir, ".history");
          mkdirSync(histDir, { recursive: true });
          atomicWriteUtf8Sync(path.join(histDir, "01.json"), `${JSON.stringify(newScene, null, 2)}\n`);
          atomicWriteUtf8Sync(
            path.join(histDir, "meta.json"),
            `${JSON.stringify({ cursor: 1, count: 1 }, null, 2)}\n`,
          );
          const wordMap = ensureWordMapForEpisode(epDir, newScene, true);
          return sendJson(res, 200, {
            ok: true,
            slug,
            scene: newScene,
            baseSha256: computeSceneSha256(newScene),
            historyMeta: { cursor: 1, count: 1 },
            wordMap,
            lintSummary: computeLintSummary(newScene, wordMap, workspaceDir),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/crew/build") {
          const body = await readJsonBody(req);
          const slug = String(body.slug ?? "");
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir) {
            return sendJson(res, 403, { error: "Forbidden episode slug." });
          }
          const promptText = String(body.prompt ?? "").trim();
          const requestedAssetPolicy: AssetAssemblyPolicy | undefined =
            body.assetPolicy === "local_only" ||
            body.assetPolicy === "smart_hybrid" ||
            body.assetPolicy === "custom_code"
              ? body.assetPolicy
              : undefined;
          const requestedCastMode: "stickman" | "mannequin" | "object_only" | undefined =
            body.castMode === "stickman" ||
            body.castMode === "mannequin" ||
            body.castMode === "object_only"
              ? body.castMode
              : undefined;
          const requestedEpisodeLang: "en" | "id" | undefined =
            body.episodeLang === "en" || body.episodeLang === "id" ? body.episodeLang : undefined;
          const validMoods = new Set([
            "daylight",
            "golden_hour",
            "studio_bright",
            "tense_lab",
            "practical_night",
            "overcast_storm",
            "dusk",
            "foggy_blue",
            "ember",
          ]);
          const requestedLightMood =
            typeof body.lightMood === "string" && validMoods.has(body.lightMood)
              ? (body.lightMood as SceneDocumentV1["environment"]["lightMood"])
              : undefined;
          const requestedCaptionStyle: SceneDocumentV1["captionStyle"] | undefined =
            body.captionStyle === "auto" ||
            body.captionStyle === "cinema_clean" ||
            body.captionStyle === "karaoke_pill" ||
            body.captionStyle === "none"
              ? body.captionStyle
              : undefined;
          const localBank = loadWorkspaceAssetBankSync(workspaceDir);
          registerCustomCatalogProps(localBank.manifest.entries.map((e) => e.catalogEntry));

          const pipelineStageParsed = PipelineStageIdSchema.safeParse(body.pipelineStage);
          const pipelineStage: PipelineStageId | undefined = pipelineStageParsed.success
            ? pipelineStageParsed.data
            : undefined;

          const result = await triggerAntigravityFilmBuild({
            workspaceDir,
            episodeSlug: slug,
            prompt: promptText,
            autopilot: Boolean(body.autopilot),
            ...(pipelineStage ? { pipelineStage } : {}),
            assetPolicy: requestedAssetPolicy,
          });

          // When running standalone without a live Antigravity daemon, ALSO immediately stage
          // the requested story on the 3D canvas while respecting any `userLockedPaths`!
          if (
            result.mode === "job_queue_fallback" &&
            promptText.length > 0 &&
            existsSync(path.join(epDir, "scene.json"))
          ) {
            const current = SceneDocumentV1Schema.parse(
              JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
            );
            const effectivePolicy: AssetAssemblyPolicy =
              requestedAssetPolicy ?? current.assetPolicy ?? "smart_hybrid";
            const durationTarget: "test8s" | "short15s" | "standard" | "full60s" | undefined =
              body.durationTarget === "test8s" ||
              body.durationTarget === "short15s" ||
              body.durationTarget === "standard" ||
              body.durationTarget === "full60s"
                ? body.durationTarget
                : undefined;
            const crewShardMatchedCatalog = searchSand3dPackVaultSync(workspaceDir, {
              query: promptText,
              stageRole: "prop",
              limit: 32,
            }).items;
            if (crewShardMatchedCatalog.length > 0) {
              registerCustomCatalogProps(crewShardMatchedCatalog);
            }
            let nextDoc = buildInstantSceneFromPrompt({
              episodeSlug: slug,
              prompt: promptText,
              assetPolicy: effectivePolicy,
              extraLocalCatalogProps: [
                ...localBank.manifest.entries.map((e) => e.catalogEntry),
                ...crewShardMatchedCatalog,
              ],
              durationTarget,
              castMode: requestedCastMode,
              episodeLang: requestedEpisodeLang,
              lightMood: requestedLightMood,
              captionStyle: requestedCaptionStyle,
              multiScene: typeof body.multiScene === "boolean" ? body.multiScene : undefined,
              baseScene: current,
            });
            for (const locked of current.userLockedPaths) {
              const segs = normalizeScenePath(locked);
              const lockedVal = readValueAtSegments(current, segs);
              if (lockedVal !== undefined) {
                try {
                  nextDoc = patchSceneDocument(
                    nextDoc,
                    [{ path: locked, value: lockedVal }],
                    { unlock: true },
                  ).document;
                } catch {
                  // Keep base locked field safe if structure differed
                }
              }
            }
            const { scene: voicedCrewDoc } = await synthesizeEpisodeHumanVoices(epDir, nextDoc);
            await prehydrateSceneSand3dPropsOnDisk(workspaceDir, voicedCrewDoc);
            const historyMeta = pushUndoSnapshotAndWriteScene(epDir, voicedCrewDoc);
            const wordMap = ensureWordMapForEpisode(epDir, voicedCrewDoc, true);
            return sendJson(res, 200, {
              ...result,
              scene: voicedCrewDoc,
              baseSha256: computeSceneSha256(voicedCrewDoc),
              historyMeta,
              wordMap,
              lintSummary: computeLintSummary(voicedCrewDoc, wordMap, workspaceDir),
            });
          }

          return sendJson(res, 200, result);
        }

        if (req.method === "POST" && pathname === "/__studio/api/episode/record-voice") {
          const body = await readJsonBody(req);
          const slug = String(body.slug ?? "");
          const beatId = String(body.beatId ?? "");
          const wavBase64 = String(body.wavBase64 ?? "");
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir || !existsSync(path.join(epDir, "scene.json"))) {
            return sendJson(res, 403, { error: "Invalid or forbidden episode slug." });
          }
          if (!/^b\d{2,3}$/.test(beatId) || !wavBase64) {
            return sendJson(res, 400, { error: "Invalid beatId or missing wavBase64 payload." });
          }

          const wavBuf = Buffer.from(wavBase64, "base64");
          // Validate RIFF/WAVE header before saving to disk
          decodeWavToStereo(new Uint8Array(wavBuf));

          const audioDir = path.join(epDir, "audio");
          mkdirSync(audioDir, { recursive: true });
          const relWav = `audio/${beatId}.wav`;
          writeFileSync(path.join(epDir, relWav), wavBuf);

          const current = SceneDocumentV1Schema.parse(
            JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
          );
          const nextDoc = SceneDocumentV1Schema.parse({
            ...current,
            beats: current.beats.map((b) =>
              b.id === beatId ? { ...b, recordedAudioPath: relWav } : b,
            ),
          });
          const historyMeta = pushUndoSnapshotAndWriteScene(epDir, nextDoc);
          const wordMap = ensureWordMapForEpisode(epDir, nextDoc, true);
          return sendJson(res, 200, {
            ok: true,
            scene: nextDoc,
            baseSha256: computeSceneSha256(nextDoc),
            historyMeta,
            wordMap,
            lintSummary: computeLintSummary(nextDoc, wordMap, workspaceDir),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/episode/synthesize-voice") {
          const body = await readJsonBody(req);
          const slug = String(body.slug ?? "");
          const beatId = typeof body.beatId === "string" ? body.beatId : undefined;
          const voiceOverride =
            typeof body.voiceId === "string" &&
            ["af_heart", "bf_emma", "am_adam", "am_michael", "am_fenrir", "bm_george"].includes(
              body.voiceId,
            )
              ? (body.voiceId as KokoroVoiceId)
              : undefined;

          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir || !existsSync(path.join(epDir, "scene.json"))) {
            return sendJson(res, 403, { error: "Invalid or forbidden episode slug." });
          }
          const current = SceneDocumentV1Schema.parse(
            JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")),
          );
          const { scene: voicedDoc, engineUsed } = await synthesizeEpisodeHumanVoices(epDir, current, {
            onlyBeatIds: beatId ? new Set([beatId]) : undefined,
            voiceOverride,
          });
          const historyMeta = pushUndoSnapshotAndWriteScene(epDir, voicedDoc);
          const wordMap = ensureWordMapForEpisode(epDir, voicedDoc, true);
          return sendJson(res, 200, {
            ok: true,
            engineUsed,
            scene: voicedDoc,
            baseSha256: computeSceneSha256(voicedDoc),
            historyMeta,
            wordMap,
            lintSummary: computeLintSummary(voicedDoc, wordMap, workspaceDir),
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/sand3d-packs/stats") {
          return sendJson(res, 200, {
            ok: true,
            stats: getSand3dPackVaultStatsSync(workspaceDir),
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/sand3d-packs/search") {
          const query = (parsedUrl.searchParams.get("q") ?? "").trim();
          const catRaw = (parsedUrl.searchParams.get("category") ?? "all").trim();
          const domRaw = (parsedUrl.searchParams.get("domain") ?? "all").trim();
          const validCats = [
            "all",
            "furniture",
            "laboratory",
            "nature",
            "street",
            "vehicle",
            "artifact",
          ] as const;
          const category = validCats.includes(catRaw as (typeof validCats)[number])
            ? (catRaw as (typeof validCats)[number])
            : "all";
          const validDomains = new Set<string>(SAND3D_VAULT_DOMAINS.map((d) => d.id));
          const domain: Sand3dVaultDomainId | "all" = validDomains.has(domRaw)
            ? (domRaw as Sand3dVaultDomainId)
            : "all";
          const stageRoleRaw = (parsedUrl.searchParams.get("stageRole") ?? "all").trim();
          const stageRole: "prop" | "vignette" | "all" =
            stageRoleRaw === "prop" || stageRoleRaw === "vignette" ? stageRoleRaw : "all";
          const articulatedOnly = parsedUrl.searchParams.get("articulated") === "1";
          const limit = Number.parseInt(parsedUrl.searchParams.get("limit") ?? "60", 10) || 60;
          const offset = Number.parseInt(parsedUrl.searchParams.get("offset") ?? "0", 10) || 0;
          const result = searchSand3dPackVaultSync(workspaceDir, {
            query,
            category,
            domain,
            articulatedOnly,
            stageRole,
            limit,
            offset,
          });
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (req.method === "GET" && pathname === "/__studio/api/sand3d/search") {
          const query = (parsedUrl.searchParams.get("q") ?? "").trim();
          const datasetParam = parsedUrl.searchParams.get("dataset") ?? "";
          const articulated = parsedUrl.searchParams.get("articulated") === "1";
          const explicitOnline = parsedUrl.searchParams.get("online") === "1";
          const validDatasets = [
            "sand3d-articraft",
            "sand3d-objaverse",
            "sand3d-nature",
            "sand3d-simready",
            "sand3d-cad",
            "sand3d-automate",
          ] as const;
          const dsFilter = validDatasets.includes(datasetParam as Sand3dDatasetShortId)
            ? [datasetParam as Sand3dDatasetShortId]
            : undefined;
          const vaultSearch = searchSand3dPackVaultSync(workspaceDir, {
            query,
            dataset: dsFilter?.[0],
            articulatedOnly: articulated,
            limit: 24,
          });
          const localPackHits = vaultSearch.hits;
          const seenHitKeys = new Set(localPackHits.map((h) => `${h.dataset}:${h.entryId}`));
          let remoteHits: Awaited<ReturnType<typeof searchSand3dHub>> = [];
          // Sovereign Local Vault Gate: 0 automatic HuggingFace calls when local vault is populated
          if (explicitOnline || vaultSearch.totalVaultAssets === 0) {
            remoteHits = await searchSand3dHub({
              query,
              datasets: dsFilter,
              preferArticulated: articulated,
              limit: 18,
            });
          }
          const mergedHits = [
            ...localPackHits,
            ...remoteHits.filter((h) => !seenHitKeys.has(`${h.dataset}:${h.entryId}`)),
          ].slice(0, 24);
          return sendJson(res, 200, {
            ok: true,
            fromLocalVaultOnly: !explicitOnline && vaultSearch.totalVaultAssets > 0,
            hits: mergedHits,
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/sand3d/thumb") {
          const rawThumb = (parsedUrl.searchParams.get("url") ?? "").trim();
          if (
            !/^https:\/\/datasets-server\.huggingface\.co\/(?:cached-)?assets\/Sandflow\//.test(
              rawThumb,
            )
          ) {
            return sendJson(res, 403, { error: "Forbidden thumbnail origin." });
          }
          try {
            const upstream = await fetch(rawThumb);
            if (!upstream.ok) {
              res.writeHead(404);
              res.end();
              return;
            }
            const imgBuf = Buffer.from(await upstream.arrayBuffer());
            setCommonHeaders(res);
            res.writeHead(200, {
              "Content-Type": upstream.headers.get("content-type") ?? "image/png",
              "Cache-Control": "public, max-age=86400",
            });
            res.end(imgBuf);
            return;
          } catch {
            res.writeHead(502);
            res.end();
            return;
          }
        }

        if (req.method === "GET" && pathname === "/__studio/api/sand3d/glb") {
          const id = (parsedUrl.searchParams.get("id") ?? "").trim();
          if (!/^[a-z0-9-]+$/.test(id)) {
            return sendJson(res, 403, { error: "Invalid sand3d runtimeAssetId." });
          }
          const cacheDir = resolveSand3dCacheDir(workspaceDir);
          const glbFile = path.join(cacheDir, `${id}.glb`);
          if (!existsSync(glbFile)) {
            return sendJson(res, 404, { error: "Cached sand3d GLB not found." });
          }
          setCommonHeaders(res);
          res.writeHead(200, {
            "Content-Type": "model/gltf-binary",
            "Cache-Control": "public, max-age=86400",
          });
          res.end(readFileSync(glbFile));
          return;
        }

        if (req.method === "POST" && pathname === "/__studio/api/sand3d/resolve") {
          const body = await readJsonBody(req);
          const query = String(body.query ?? "").trim();
          const dataset =
            typeof body.dataset === "string" && body.dataset.length > 0
              ? (body.dataset as Sand3dDatasetShortId)
              : undefined;
          const entryId =
            typeof body.entryId === "string" && body.entryId.length > 0 ? body.entryId : undefined;
          const usdaPath =
            typeof body.usdaPath === "string" && body.usdaPath.length > 0
              ? body.usdaPath
              : undefined;
          if (!query) {
            return sendJson(res, 400, { error: "Missing sand3d query." });
          }

          const cacheDir = resolveSand3dCacheDir(workspaceDir);
          const requestedRuntimeId = computeSand3dRuntimeAssetId({ query, dataset, entryId });
          const cachedGlbPath = path.join(cacheDir, `${requestedRuntimeId}.glb`);
          if (existsSync(cachedGlbPath)) {
            const glbBuf = readFileSync(cachedGlbPath);
            return sendJson(res, 200, {
              ok: true,
              cached: true,
              runtimeAssetId: requestedRuntimeId,
              glbBase64: glbBuf.toString("base64"),
            });
          }

          if (dataset && entryId) {
            const bakedOrigin = await ensureSand3dVaultAssetBakedAsync(workspaceDir, {
              dataset,
              entryId,
            });
            if (bakedOrigin) {
              registerCustomCatalogProps([bakedOrigin.catalogEntry]);
              return sendJson(res, 200, {
                ok: true,
                cached: true,
                fromLocalShard: bakedOrigin.catalogEntry.vaultDomain ?? "sand3d-vault",
                runtimeAssetId: requestedRuntimeId,
                requestedRuntimeId,
                glbBase64: Buffer.from(bakedOrigin.glbBytes).toString("base64"),
                ...(bakedOrigin.proxyBytes
                  ? { proxyGlbBase64: Buffer.from(bakedOrigin.proxyBytes).toString("base64") }
                  : {}),
                dimensions: bakedOrigin.catalogEntry.dimensions,
                catalogEntry: bakedOrigin.catalogEntry,
              });
            }
          }

          // Query local vault by semantic keyword before considering remote HuggingFace
          const vaultQueryMatch = pickRelevantSand3dVaultMatch(workspaceDir, {
            query,
            dataset,
            stageRole: "prop",
          });
          if (vaultQueryMatch) {
            const matchedItem = vaultQueryMatch;
            const bakedMatch = await ensureSand3dVaultAssetBakedAsync(workspaceDir, {
              assetId: matchedItem.id,
            });
            if (bakedMatch) {
              registerCustomCatalogProps([bakedMatch.catalogEntry]);
              return sendJson(res, 200, {
                ok: true,
                cached: true,
                fromLocalShard: bakedMatch.catalogEntry.vaultDomain ?? "sand3d-vault",
                runtimeAssetId: requestedRuntimeId,
                requestedRuntimeId,
                glbBase64: Buffer.from(bakedMatch.glbBytes).toString("base64"),
                ...(bakedMatch.proxyBytes
                  ? { proxyGlbBase64: Buffer.from(bakedMatch.proxyBytes).toString("base64") }
                  : {}),
                dimensions: bakedMatch.catalogEntry.dimensions,
                catalogEntry: bakedMatch.catalogEntry,
              });
            }
          }

          // Sovereign Offline Default: 0 automatic HuggingFace fallback calls unless `allowRemote: true` or local `usdaPath` is provided
          if (body.allowRemote !== true && !usdaPath) {
            return sendJson(res, 404, {
              ok: false,
              error: "Asset unmatched in local sand3d-vault (offline sovereign mode uses bundled fallbackAssetId).",
            });
          }

          const compiled = await resolveAndCompileSand3dAsset({
            query,
            dataset,
            entryId,
            usdaPath,
          });
          if (!compiled) {
            return sendJson(res, 404, {
              ok: false,
              error: "No matching Sand3D asset available (offline or query unmatched).",
            });
          }

          writeFileSync(
            path.join(cacheDir, `${compiled.runtimeAssetId}.glb`),
            compiled.conversion.glbBytes,
          );
          if (compiled.runtimeAssetId !== requestedRuntimeId) {
            writeFileSync(cachedGlbPath, compiled.conversion.glbBytes);
          }
          recordSand3dAttribution(workspaceDir, compiled.attribution);

          return sendJson(res, 200, {
            ok: true,
            cached: false,
            runtimeAssetId: compiled.runtimeAssetId,
            requestedRuntimeId,
            glbBase64: Buffer.from(compiled.conversion.glbBytes).toString("base64"),
            dimensions: compiled.conversion.dimensions,
            triangleCount: compiled.conversion.triangleCount,
            joints: compiled.conversion.joints,
            attribution: compiled.attribution,
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/pipeline/state") {
          const slug = (parsedUrl.searchParams.get("slug") ?? "").trim();
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir || !existsSync(epDir)) {
            return sendJson(res, 404, { ok: false, error: "Episode folder not found." });
          }
          let storyBrief = null;
          const briefPath = path.join(epDir, "01-story-brief.json");
          if (existsSync(briefPath)) {
            try {
              storyBrief = StoryBriefV1Schema.parse(JSON.parse(readFileSync(briefPath, "utf8")));
            } catch {
              storyBrief = null;
            }
          }
          let worldKit = null;
          const worldPath = path.join(epDir, "02-world-kit.json");
          if (existsSync(worldPath)) {
            try {
              worldKit = WorldKitV1Schema.parse(JSON.parse(readFileSync(worldPath, "utf8")));
            } catch {
              worldKit = null;
            }
          }
          let scene: SceneDocumentV1 | null = null;
          const scenePath = path.join(epDir, "scene.json");
          if (existsSync(scenePath)) {
            try {
              scene = SceneDocumentV1Schema.parse(JSON.parse(readFileSync(scenePath, "utf8")));
            } catch {
              scene = null;
            }
          }
          if (!worldKit && scene?.environment.worldKit) {
            worldKit = scene.environment.worldKit;
          }
          const audioDir = path.join(epDir, "audio");
          const voicedBeats = scene
            ? scene.beats.filter((b) => existsSync(path.join(audioDir, `${b.id}.wav`))).length
            : 0;
          const totalBeats = scene?.beats.length ?? storyBrief?.beats.length ?? 0;
          const bank = loadWorkspaceAssetBankSync(workspaceDir);

          return sendJson(res, 200, {
            ok: true,
            slug,
            storyBrief,
            worldKit,
            hasScene: Boolean(scene),
            voicedBeats,
            totalBeats,
            assetBankCount: bank.manifest.entries.length,
            stages: {
              story: storyBrief ? "ready" : scene ? "inferred" : "pending",
              world: worldKit ? "ready" : scene ? "inferred" : "pending",
              assets: "ready",
              scene: scene ? "ready" : "pending",
              voice:
                totalBeats > 0 && voicedBeats >= totalBeats
                  ? "ready"
                  : voicedBeats > 0
                    ? "partial"
                    : "pending",
              qa: scene ? "ready" : "pending",
            },
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/sculta/compile") {
          const body = await readJsonBody(req);
          const script = String(body.script ?? "").trim();
          if (!script) {
            return sendJson(res, 400, { ok: false, error: "Missing Sculta-Pipe script." });
          }
          const rawId = String(body.assetId ?? `sculta-${Date.now().toString(36)}`).trim();
          const assetId = sanitizeLocalBankAssetId(rawId);
          const titleEn = String(body.titleEn ?? assetId).trim() || assetId;
          const titleId = String(body.titleId ?? titleEn).trim() || titleEn;
          const category =
            typeof body.category === "string" &&
            ["furniture", "laboratory", "nature", "street", "vehicle", "artifact"].includes(body.category)
              ? (body.category as "artifact")
              : "artifact";
          const built = buildHeroAssetWithScultaSync({
            script,
            pinToWorkspaceDir: workspaceDir,
            assetId,
            titleEn,
            titleId,
            category,
          });
          if (!built.ok || !built.glbBytes) {
            return sendJson(res, 400, {
              ok: false,
              error: built.stderr || "Sculta compilation failed.",
              stdout: built.stdout,
            });
          }
          const rawRootAbs = path.resolve(options.workspaceDir);
          if (rawRootAbs !== workspaceDir && existsSync(path.join(rawRootAbs, "pnpm-workspace.yaml"))) {
            buildHeroAssetWithScultaSync({
              script,
              pinToWorkspaceDir: rawRootAbs,
              assetId,
              titleEn,
              titleId,
              category,
            });
          }
          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          registerCustomCatalogProps(bank.manifest.entries.map((e) => e.catalogEntry));
          return sendJson(res, 200, {
            ok: true,
            assetId,
            catalogEntry: built.pinnedCatalogEntry,
            glbBase64: Buffer.from(built.glbBytes).toString("base64"),
            previewPngDataUri: built.previewPngBytes
              ? `data:image/png;base64,${Buffer.from(built.previewPngBytes).toString("base64")}`
              : undefined,
            stdout: built.stdout,
            entries: bank.manifest.entries,
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/intent/apply") {
          // Film Intent from any AI path → validated intent → film written to the episode folder.
          const body = await readJsonBody(req);
          const pick = <V extends string>(v: unknown, allowed: readonly V[]): V | undefined =>
            typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as V) : undefined;
          const reply: unknown = typeof body.reply === "string" ? body.reply : body.intent;
          if (reply === undefined || reply === null || reply === "") {
            return sendJson(res, 400, { ok: false, error: "Paste the AI reply first." });
          }
          const lang = pick(body.lang, ["en", "id"] as const);
          const aspect = pick(body.aspect, ["16:9", "9:16", "1:1"] as const);
          const duration = pick(body.duration, ["test8s", "short15s", "standard", "full60s"] as const);
          const intake = intakeFilmIntent(reply, {
            ...(lang ? { lang } : {}),
            ...(aspect ? { aspect } : {}),
            ...(duration ? { duration } : {}),
            ...(typeof body.idea === "string" ? { idea: body.idea.slice(0, 2000) } : {}),
          });
          const intakeReport = {
            source: intake.source,
            fixes: intake.fixes,
            ambiguities: intake.ambiguities,
            errors: intake.errors,
            needsRepair: intake.needsRepair,
            repairPrompt: intake.repairPrompt,
          };
          if (!intake.ok || !intake.intent) return sendJson(res, 200, { ok: false, intake: intakeReport });

          const requested = typeof body.slug === "string" ? body.slug.trim() : "";
          const requestedDir = requested ? safeEpisodeDir(workspaceDir, requested) : null;
          const replacing = Boolean(requestedDir && existsSync(path.join(requestedDir, "scene.json")));
          let slug = requested;
          if (!replacing) {
            const base =
              intake.intent.title
                .toLowerCase()
                .normalize("NFKD")
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-+|-+$/g, "")
                .slice(0, 48) || "film";
            slug = base;
            for (let n = 2; safeEpisodeDir(workspaceDir, slug) && existsSync(safeEpisodeDir(workspaceDir, slug)!); n += 1) {
              slug = `${base}-${n}`;
            }
          }
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir) return sendJson(res, 403, { ok: false, error: "Forbidden episode slug." });
          mkdirSync(epDir, { recursive: true });

          const localBank = loadWorkspaceAssetBankSync(workspaceDir);
          const channelBrandPath = path.join(workspaceDir, "channel-brand.json");
          const assetPolicy: AssetAssemblyPolicy =
            pick(body.assetPolicy, ["local_only", "smart_hybrid", "custom_code"] as const) ??
            (existsSync(channelBrandPath)
              ? (ChannelBrandSchema.parse(JSON.parse(readFileSync(channelBrandPath, "utf8"))).defaultAssetPolicy ??
                "smart_hybrid")
              : "smart_hybrid");
          const baseScene = replacing
            ? SceneDocumentV1Schema.parse(JSON.parse(readFileSync(path.join(epDir, "scene.json"), "utf8")))
            : undefined;
          const film = directFilm(intake.intent, {
            slug,
            assetPolicy,
            extraLocalCatalogProps: localBank.manifest.entries.map((e) => e.catalogEntry),
            ...(typeof body.styleId === "string" && body.styleId ? { preferredStyleId: body.styleId } : {}),
            ...(baseScene ? { baseScene } : {}),
          });
          const built = SceneDocumentV1Schema.parse({ ...film.scene, episodeSlug: slug });
          const { scene } = await synthesizeEpisodeHumanVoices(epDir, built);
          await prehydrateSceneSand3dPropsOnDisk(workspaceDir, scene);

          const writeJson = (name: string, value: unknown) =>
            atomicWriteUtf8Sync(path.join(epDir, name), `${JSON.stringify(value, null, 2)}\n`);
          writeJson("00-film-intent.json", intake.intent);
          writeJson("01-story-brief.json", { ...film.storyBrief, episodeSlug: slug });
          writeJson("02-world-kit.json", film.worldKit);
          let historyMeta: UndoMeta;
          if (replacing) {
            historyMeta = pushUndoSnapshotAndWriteScene(epDir, scene);
          } else {
            writeJson("scene.json", scene);
            const histDir = path.join(epDir, ".history");
            mkdirSync(histDir, { recursive: true });
            atomicWriteUtf8Sync(path.join(histDir, "01.json"), `${JSON.stringify(scene, null, 2)}\n`);
            atomicWriteUtf8Sync(path.join(histDir, "meta.json"), `${JSON.stringify({ cursor: 1, count: 1 }, null, 2)}\n`);
            historyMeta = { cursor: 1, count: 1 } as UndoMeta;
          }
          const wordMap = ensureWordMapForEpisode(epDir, scene, true);
          return sendJson(res, 200, {
            ok: true,
            slug,
            intake: intakeReport,
            intent: intake.intent,
            warnings: film.warnings,
            scene,
            baseSha256: computeSceneSha256(scene),
            historyMeta,
            wordMap,
            lintSummary: computeLintSummary(scene, wordMap, workspaceDir),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/pipeline/import-stage") {
          const body = await readJsonBody(req);
          const slug = String(body.slug ?? "").trim();
          const rawText = String(body.rawText ?? "").trim();
          const epDir = safeEpisodeDir(workspaceDir, slug);
          if (!epDir || !existsSync(epDir)) {
            return sendJson(res, 404, { ok: false, error: "Invalid episode slug." });
          }
          if (!rawText) {
            return sendJson(res, 400, { ok: false, error: "Paste an AI JSON or Sculta-Pipe reply first." });
          }

          const classified = classifyUniversalAiReply(rawText);
          try {
            if (classified.kind === "story_brief") {
              const brief = StoryBriefV1Schema.parse(classified.parsedJson);
              atomicWriteUtf8Sync(
                path.join(epDir, "01-story-brief.json"),
                `${JSON.stringify(brief, null, 2)}\n`,
              );
              return sendJson(res, 200, {
                ok: true,
                kind: "story_brief",
                summary: classified.summary,
                storyBrief: brief,
              });
            }

            if (classified.kind === "world_kit") {
              const worldKit = WorldKitV1Schema.parse(classified.parsedJson);
              atomicWriteUtf8Sync(
                path.join(epDir, "02-world-kit.json"),
                `${JSON.stringify(worldKit, null, 2)}\n`,
              );
              let updatedScene: SceneDocumentV1 | undefined;
              let historyMeta: UndoMeta | undefined;
              let wordMap: EpisodeWordMap | undefined;
              const scenePath = path.join(epDir, "scene.json");
              if (existsSync(scenePath)) {
                const cur = SceneDocumentV1Schema.parse(JSON.parse(readFileSync(scenePath, "utf8")));
                const nextScenes =
                  cur.scenes.length > 0
                    ? cur.scenes.map((s, idx) =>
                        idx === 0
                          ? {
                              ...s,
                              environment: {
                                ...s.environment,
                                builder: worldKit.baseBuilder,
                                lightMood: worldKit.lightMood,
                                timeOfDay01: worldKit.timeOfDay01,
                                weather: worldKit.weather,
                                keyFillRatio: worldKit.keyFillRatio,
                                worldKit,
                              },
                            }
                          : s,
                      )
                    : cur.scenes;
                updatedScene = SceneDocumentV1Schema.parse({
                  ...cur,
                  environment: {
                    ...cur.environment,
                    builder: worldKit.baseBuilder,
                    lightMood: worldKit.lightMood,
                    timeOfDay01: worldKit.timeOfDay01,
                    weather: worldKit.weather,
                    keyFillRatio: worldKit.keyFillRatio,
                    worldKit,
                  },
                  scenes: nextScenes,
                });
                historyMeta = pushUndoSnapshotAndWriteScene(epDir, updatedScene);
                wordMap = ensureWordMapForEpisode(epDir, updatedScene, false);
              }
              return sendJson(res, 200, {
                ok: true,
                kind: "world_kit",
                summary: classified.summary,
                worldKit,
                ...(updatedScene
                  ? {
                      scene: updatedScene,
                      baseSha256: computeSceneSha256(updatedScene),
                      historyMeta,
                      wordMap,
                      lintSummary: wordMap ? computeLintSummary(updatedScene, wordMap, workspaceDir) : undefined,
                    }
                  : {}),
              });
            }

            if (classified.kind === "sculta_script" && classified.scultaScript) {
              const assetId = sanitizeLocalBankAssetId(
                String(body.assetId ?? `sculta-${Date.now().toString(36)}`),
              );
              const titleEn = String(body.titleEn ?? assetId).trim() || assetId;
              const built = buildHeroAssetWithScultaSync({
                script: classified.scultaScript,
                pinToWorkspaceDir: workspaceDir,
                assetId,
                titleEn,
                titleId: titleEn,
                category: "artifact",
              });
              if (!built.ok || !built.glbBytes) {
                return sendJson(res, 400, {
                  ok: false,
                  error: built.stderr || "Sculta compilation error.",
                });
              }
              const bank = loadWorkspaceAssetBankSync(workspaceDir);
              registerCustomCatalogProps(bank.manifest.entries.map((e) => e.catalogEntry));
              return sendJson(res, 200, {
                ok: true,
                kind: "sculta_script",
                summary: `Compiled Sculta .glb '${assetId}' (${(built.glbBytes.byteLength / 1024).toFixed(1)} KB)`,
                assetId,
                glbBase64: Buffer.from(built.glbBytes).toString("base64"),
                previewPngDataUri: built.previewPngBytes
                  ? `data:image/png;base64,${Buffer.from(built.previewPngBytes).toString("base64")}`
                  : undefined,
                entries: bank.manifest.entries,
              });
            }

            if (classified.kind === "foundry_asset" && classified.parsedJson) {
              const recs = compileDeclarativeFoundryPayloadToBankRecords(classified.parsedJson);
              let latestManifest = loadWorkspaceAssetBankSync(workspaceDir).manifest;
              for (let i = recs.length - 1; i >= 0; i -= 1) {
                const rec = recs[i]!;
                latestManifest = saveEntryToWorkspaceAssetBankSync(
                  workspaceDir,
                  rec.entry,
                  rec.glbBytes,
                  rec.authoringSpec,
                );
              }
              registerCustomCatalogProps(latestManifest.entries.map((e) => e.catalogEntry));
              return sendJson(res, 200, {
                ok: true,
                kind: "foundry_asset",
                summary: `Compiled ${recs.length} Foundry 3D asset(s)`,
                entries: latestManifest.entries,
                glbBase64: recs[0] ? Buffer.from(recs[0].glbBytes).toString("base64") : undefined,
                assetId: recs[0]?.entry.catalogEntry.id,
              });
            }

            if (classified.kind === "scene_document" && classified.parsedJson) {
              const parsedScene = SceneDocumentV1Schema.parse({
                ...(classified.parsedJson as Record<string, unknown>),
                episodeSlug: slug,
              });
              const historyMeta = pushUndoSnapshotAndWriteScene(epDir, parsedScene);
              const wordMap = ensureWordMapForEpisode(epDir, parsedScene, true);
              return sendJson(res, 200, {
                ok: true,
                kind: "scene_document",
                summary: classified.summary,
                scene: parsedScene,
                baseSha256: computeSceneSha256(parsedScene),
                historyMeta,
                wordMap,
                lintSummary: computeLintSummary(parsedScene, wordMap, workspaceDir),
              });
            }

            return sendJson(res, 400, {
              ok: false,
              error: `Unsupported or unrecognized AI reply (${classified.summary}).`,
            });
          } catch (err) {
            return sendJson(res, 400, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        if (req.method === "GET" && pathname === "/__studio/api/asset-bank") {
          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          registerCustomCatalogProps(bank.manifest.entries.map((e) => e.catalogEntry));
          return sendJson(res, 200, { ok: true, entries: bank.manifest.entries });
        }

        if (req.method === "GET" && pathname === "/__studio/api/asset-bank/spec") {
          const id = (parsedUrl.searchParams.get("id") ?? "").trim();
          if (!/^[a-z0-9-]+$/.test(id)) {
            return sendJson(res, 403, { ok: false, error: "Invalid Local Asset Bank id." });
          }
          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          const authoringSpec = bank.authoringSpecsById.get(id) ?? null;
          if (!authoringSpec) {
            return sendJson(res, 200, { ok: true, id, authoringSpec: null });
          }
          try {
            const strictRaw = compileAuthoringToStrictSpec(authoringSpec);
            const strictSpec = DeclarativeFoundrySpecSchema.parse(strictRaw);
            const validation = validateStrictFoundrySpec(strictSpec);
            const jointTableText = formatJointTableForPrompt5(
              strictSpec,
              validation.restDimensions[1] || 0.5,
            );
            const migrationTable = buildMigrationTableFromStrictSpec(strictSpec);
            return sendJson(res, 200, {
              ok: true,
              id,
              authoringSpec,
              strictSpec,
              validation,
              jointTableText,
              migrationTable,
            });
          } catch (err) {
            return sendJson(res, 200, {
              ok: true,
              id,
              authoringSpec,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/auto-snap") {
          const body = await readJsonBody(req);
          const id = String(body.id ?? "").trim();
          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          const authoringSpec = bank.authoringSpecsById.get(id);
          if (!authoringSpec) {
            return sendJson(res, 404, {
              ok: false,
              error: `No authoring JSON stored for '${id}'.`,
            });
          }
          try {
            const strictBefore = compileAuthoringToStrictSpec(authoringSpec);
            const valBefore = validateStrictFoundrySpec(strictBefore);
            const snappedAuthoring = autoSnapAuthoringToGround(authoringSpec, valBefore.restMinY);
            const compiled = compileDeclarativeFoundrySpecToBankRecord(snappedAuthoring);
            const nextManifest = saveEntryToWorkspaceAssetBankSync(
              workspaceDir,
              compiled.entry,
              compiled.glbBytes,
              compiled.authoringSpec,
            );
            const rawRootAbs = path.resolve(options.workspaceDir);
            if (
              rawRootAbs !== workspaceDir &&
              existsSync(path.join(rawRootAbs, "pnpm-workspace.yaml"))
            ) {
              saveEntryToWorkspaceAssetBankSync(
                rawRootAbs,
                compiled.entry,
                compiled.glbBytes,
                compiled.authoringSpec,
              );
            }
            registerCustomCatalogProps(nextManifest.entries.map((e) => e.catalogEntry));
            return sendJson(res, 200, {
              ok: true,
              entry: compiled.entry,
              glbBase64: Buffer.from(compiled.glbBytes).toString("base64"),
              authoringSpec: compiled.authoringSpec,
              validation: compiled.validation,
              entries: nextManifest.entries,
            });
          } catch (err) {
            return sendJson(res, 400, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        if (req.method === "POST" && pathname === "/__studio/api/motion-bank/remove") {
          const body = await readJsonBody(req);
          const id = String(body.id ?? "").trim();
          const updated = removeLibraryFromWorkspaceMotionBankSync(workspaceDir, id);
          const rawRootAbs = path.resolve(options.workspaceDir);
          if (
            rawRootAbs !== workspaceDir &&
            existsSync(path.join(rawRootAbs, "pnpm-workspace.yaml"))
          ) {
            removeLibraryFromWorkspaceMotionBankSync(rawRootAbs, id);
          }
          clearCustomMotionClips();
          registerCustomMotionLibraries(updated.libraries);
          return sendJson(res, 200, {
            ok: true,
            customMotionLibraries: updated.libraries,
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/asset-bank/glb") {
          const id = (parsedUrl.searchParams.get("id") ?? "").trim();
          const preferProxyOnly = parsedUrl.searchParams.get("lod") === "proxy";
          if (!/^[a-z0-9-]+$/.test(id)) {
            return sendJson(res, 403, { error: "Invalid Local Asset Bank id." });
          }
          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          let bytes =
            bank.glbBytesById.get(id) ??
            extractSand3dPackAssetGlbSync(workspaceDir, id, { preferProxy: preferProxyOnly });
          let proxyBytes = !preferProxyOnly
            ? extractSand3dPackAssetProxyOnlySync(workspaceDir, id)
            : null;
          let bakedCatalogEntry: ReturnType<typeof findCatalogProp> | undefined;

          if (!bytes && id.startsWith("s3d-")) {
            const baked = await ensureSand3dVaultAssetBakedAsync(workspaceDir, { assetId: id });
            if (baked) {
              registerCustomCatalogProps([baked.catalogEntry]);
              bakedCatalogEntry = baked.catalogEntry;
              bytes =
                preferProxyOnly && baked.proxyBytes ? baked.proxyBytes : baked.glbBytes;
              proxyBytes = !preferProxyOnly && baked.proxyBytes ? baked.proxyBytes : null;
            }
          }

          if (!bytes) {
            return sendJson(res, 404, { ok: false, error: "Local Asset Bank GLB not found." });
          }
          return sendJson(res, 200, {
            ok: true,
            id,
            glbBase64: Buffer.from(bytes).toString("base64"),
            ...(proxyBytes ? { proxyGlbBase64: Buffer.from(proxyBytes).toString("base64") } : {}),
            ...(bakedCatalogEntry ? { catalogEntry: bakedCatalogEntry } : {}),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/pin") {
          const body = await readJsonBody(req);
          const rawUsdaText = typeof body.usdaText === "string" ? body.usdaText.trim() : "";
          const query = String(body.query ?? body.title ?? "").trim();
          const dataset =
            typeof body.dataset === "string" && body.dataset.length > 0
              ? (body.dataset as Sand3dDatasetShortId)
              : undefined;
          const entryId =
            typeof body.entryId === "string" && body.entryId.length > 0
              ? body.entryId
              : undefined;
          const usdaPath =
            typeof body.usdaPath === "string" && body.usdaPath.length > 0
              ? body.usdaPath
              : undefined;

          let pinnedRecord: ReturnType<typeof compileSand3dBundleToBankRecord> | null = null;
          if (rawUsdaText.startsWith("#usda")) {
            const title = query || "pinned_asset";
            const ds = dataset ?? "sand3d-objaverse";
            const eid = entryId ?? `local-${Date.now().toString(36)}`;
            const runtimeId = computeSand3dRuntimeAssetId({ query: title, dataset: ds, entryId: eid });
            const conversion = convertSand3dUsdaToGlb(rawUsdaText, { assetId: runtimeId });
            pinnedRecord = compileSand3dBundleToBankRecord(
              {
                runtimeAssetId: runtimeId,
                hit: {
                  dataset: ds,
                  entryId: eid,
                  title,
                  family: title,
                  usdaPath: usdaPath ?? `${eid}.usda`,
                  usdaBytes: rawUsdaText.length,
                  nJoints: conversion.joints.length,
                  nParts: Math.max(1, conversion.joints.length + 1),
                  fScore: 0.9,
                  relevanceScore: 200,
                  license: "CC-BY-4.0",
                  datasetUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
                  usdaDownloadUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
                },
                conversion,
                attribution: {
                  runtimeAssetId: runtimeId,
                  dataset: ds,
                  entryId: eid,
                  title,
                  license: "CC-BY-4.0",
                  citation: `Sand3D (${ds}/${eid}, "${title}") — CC-BY-4.0`,
                  sourceUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
                },
              },
              {
                customId: typeof body.customId === "string" ? body.customId : undefined,
                customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
                customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
              },
            );
          } else {
            if (!query) {
              return sendJson(res, 400, { ok: false, error: "Missing Sand3D query to pin." });
            }
            pinnedRecord = await resolveAndPinSand3dToBankRecord({
              query,
              dataset,
              entryId,
              usdaPath,
              customId: typeof body.customId === "string" ? body.customId : undefined,
              customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
              customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
            });
          }

          if (!pinnedRecord) {
            return sendJson(res, 404, {
              ok: false,
              error: "Unable to resolve Sand3D asset for Local Bank pinning.",
            });
          }

          const nextManifest = saveEntryToWorkspaceAssetBankSync(
            workspaceDir,
            pinnedRecord.entry,
            pinnedRecord.glbBytes,
          );
          registerCustomCatalogProps(nextManifest.entries.map((e) => e.catalogEntry));
          if (pinnedRecord.entry.sand3dOrigin) {
            recordSand3dAttribution(workspaceDir, {
              runtimeAssetId: pinnedRecord.entry.catalogEntry.id,
              dataset: pinnedRecord.entry.sand3dOrigin.dataset as Sand3dDatasetShortId,
              entryId: pinnedRecord.entry.sand3dOrigin.entryId,
              title: pinnedRecord.entry.catalogEntry.titleEn,
              license: "CC-BY-4.0",
              citation: pinnedRecord.entry.sand3dOrigin.citation,
              sourceUrl: pinnedRecord.entry.sand3dOrigin.sourceUrl,
            });
          }

          return sendJson(res, 200, {
            ok: true,
            entry: pinnedRecord.entry,
            entries: nextManifest.entries,
            glbBase64: Buffer.from(pinnedRecord.glbBytes).toString("base64"),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/promote-part-joint") {
          const body = await readJsonBody(req);
          const sourceAssetId = String(body.sourceAssetId ?? "").trim();
          const partName = String(body.partName ?? "").trim();
          if (!sourceAssetId || !partName) {
            return sendJson(res, 400, {
              ok: false,
              error: "Missing sourceAssetId or partName.",
            });
          }

          const bank = loadWorkspaceAssetBankSync(workspaceDir);
          const sourceGlbBytes =
            bank.glbBytesById.get(sourceAssetId) ??
            extractSand3dPackAssetGlbSync(workspaceDir, sourceAssetId) ??
            getRawGlbBytesForAssetSync(sourceAssetId);
          if (!sourceGlbBytes) {
            return sendJson(res, 404, {
              ok: false,
              error: `Source .glb binary for '${sourceAssetId}' not found.`,
            });
          }

          const sourceCatalogEntry =
            bank.manifest.entries.find((e) => e.catalogEntry.id === sourceAssetId)?.catalogEntry ??
            findCatalogProp(sourceAssetId) ??
            getSand3dPackEntryByIdSync(workspaceDir, sourceAssetId)?.entry.catalogEntry;
          if (!sourceCatalogEntry) {
            return sendJson(res, 404, {
              ok: false,
              error: `Catalog metadata for '${sourceAssetId}' not found.`,
            });
          }

          const jointType = body.jointType === "prismatic" ? "prismatic" : "revolute";
          const rawAxis = Array.isArray(body.axis) ? body.axis : [0, 1, 0];
          const axis: [number, number, number] = [
            Number(rawAxis[0] ?? 0),
            Number(rawAxis[1] ?? 1),
            Number(rawAxis[2] ?? 0),
          ];
          const min =
            typeof body.min === "number"
              ? body.min
              : jointType === "prismatic"
                ? 0
                : -1.85;
          const max =
            typeof body.max === "number"
              ? body.max
              : jointType === "prismatic"
                ? 0.32
                : 1.85;

          const promoted = promoteAssetPartToJoint({
            sourceGlbBytes,
            sourceCatalogEntry,
            partName,
            jointId: typeof body.jointId === "string" ? body.jointId : undefined,
            jointType,
            axis,
            min,
            max,
            initial: typeof body.initial === "number" ? body.initial : 0,
            customId: typeof body.customId === "string" ? body.customId : undefined,
            customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
            customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
          });

          const nextManifest = saveEntryToWorkspaceAssetBankSync(
            workspaceDir,
            promoted.entry,
            promoted.glbBytes,
          );
          registerCustomCatalogProps(nextManifest.entries.map((e) => e.catalogEntry));

          return sendJson(res, 200, {
            ok: true,
            jointId: promoted.jointId,
            entry: promoted.entry,
            entries: nextManifest.entries,
            glbBase64: Buffer.from(promoted.glbBytes).toString("base64"),
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/foundry-build") {
          const body = await readJsonBody(req);
          const compiled = compileDeclarativeFoundrySpecToBankRecord(body.spec ?? body);
          const nextManifest = saveEntryToWorkspaceAssetBankSync(
            workspaceDir,
            compiled.entry,
            compiled.glbBytes,
            compiled.authoringSpec,
          );
          registerCustomCatalogProps(nextManifest.entries.map((e) => e.catalogEntry));
          return sendJson(res, 200, {
            ok: true,
            entry: compiled.entry,
            entries: nextManifest.entries,
            glbBase64: Buffer.from(compiled.glbBytes).toString("base64"),
            validation: compiled.validation,
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/import") {
          const body = await readJsonBody(req);
          const kind = String(body.kind ?? "foundry_json").trim();
          const rawRootAbs = path.resolve(options.workspaceDir);
          const mirrorToMonorepoRoot =
            body.persistToRoot !== false &&
            rawRootAbs !== workspaceDir &&
            existsSync(path.join(rawRootAbs, "pnpm-workspace.yaml"));

          const compiledRecords: Array<{
            entry: ReturnType<typeof compileDeclarativeFoundrySpecToBankRecord>["entry"];
            glbBytes: Uint8Array;
            authoringSpec?: Record<string, unknown>;
            validation?: CompiledFoundryBankRecord["validation"];
          }> = [];
          let resultKind: "foundry_asset" | "foundry_patch" | "glb" | "usda" = "foundry_asset";

          try {
            if (
              kind === "foundry_json" ||
              kind === "auto_json" ||
              kind === "foundry_patch" ||
              kind === "motion_library"
            ) {
              const rawPayload =
                typeof body.jsonText === "string"
                  ? extractJsonFromAiReply(body.jsonText)
                  : (body.payload ?? body.specs ?? body.spec ?? body);
              const detected =
                kind === "motion_library"
                  ? "motion_library"
                  : kind === "foundry_patch"
                    ? "foundry_patch"
                    : classifyExternalAiJsonPayload(rawPayload);

              if (detected === "motion_library") {
                const libs = parseMotionLibraryPayload(rawPayload);
                let latestMotionBank = loadWorkspaceMotionBankSync(workspaceDir);
                for (let i = libs.length - 1; i >= 0; i -= 1) {
                  latestMotionBank = saveLibraryToWorkspaceMotionBankSync(workspaceDir, libs[i]!);
                  if (mirrorToMonorepoRoot) {
                    saveLibraryToWorkspaceMotionBankSync(rawRootAbs, libs[i]!);
                  }
                }
                clearCustomMotionClips();
                registerCustomMotionLibraries(latestMotionBank.libraries);
                return sendJson(res, 200, {
                  ok: true,
                  resultKind: "motion_library",
                  importedLibraries: libs,
                  customMotionLibraries: latestMotionBank.libraries,
                });
              }

              if (detected === "foundry_patch") {
                resultKind = "foundry_patch";
                const patches = Array.isArray(rawPayload) ? rawPayload : [rawPayload];
                const bank = loadWorkspaceAssetBankSync(workspaceDir);
                for (const patchObj of patches) {
                  const targetRaw = String(
                    (patchObj as { targetAssetId?: string }).targetAssetId ??
                      body.targetAssetId ??
                      "",
                  );
                  const sanitizedTarget = sanitizeLocalBankAssetId(targetRaw);
                  const baseAuthoring =
                    (body.baseAuthoringSpec as Record<string, unknown> | undefined) ??
                    bank.authoringSpecsById.get(targetRaw) ??
                    bank.authoringSpecsById.get(sanitizedTarget);
                  if (!baseAuthoring) {
                    return sendJson(res, 404, {
                      ok: false,
                      error: `Target asset '${targetRaw}' does not have stored Authoring JSON in Local Asset Bank yet. Import its base Turn-1 / Authoring JSON first.`,
                    });
                  }
                  const patchedAuthoring = applyFoundryPatch(baseAuthoring, patchObj);
                  const rec = compileDeclarativeFoundrySpecToBankRecord(patchedAuthoring);
                  bank.authoringSpecsById.set(rec.entry.catalogEntry.id, rec.authoringSpec);
                  compiledRecords.push(rec);
                }
              } else {
                compiledRecords.push(...compileDeclarativeFoundryPayloadToBankRecords(rawPayload));
              }
            } else if (kind === "glb") {
              resultKind = "glb";
              const glbBase64 = String(body.glbBase64 ?? "").trim();
              if (!glbBase64) {
                return sendJson(res, 400, { ok: false, error: "Missing glbBase64 payload." });
              }
              const buf = Buffer.from(glbBase64, "base64");
              const rec = compileExternalGlbBytesToBankRecord({
                glbBytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
                id: typeof body.customId === "string" ? body.customId : undefined,
                fileName: typeof body.fileName === "string" ? body.fileName : undefined,
                titleEn: typeof body.titleEn === "string" ? body.titleEn : undefined,
                titleId: typeof body.titleId === "string" ? body.titleId : undefined,
                category:
                  typeof body.category === "string"
                    ? (body.category as "artifact")
                    : undefined,
              });
              compiledRecords.push(rec);
            } else if (kind === "usda") {
              resultKind = "usda";
              const usdaText = String(body.usdaText ?? "").trim();
              if (!usdaText) {
                return sendJson(res, 400, { ok: false, error: "Missing usdaText payload." });
              }
              const title = String(body.title ?? "External OpenUSD Asset").trim() || "External OpenUSD Asset";
              const runtimeId = computeSand3dRuntimeAssetId({
                query: title,
                dataset: "sand3d-articraft",
                entryId: body.customId ? String(body.customId) : title,
              });
              const conversion = convertSand3dUsdaToGlb(usdaText, { assetId: runtimeId });
              const pinned = compileSand3dBundleToBankRecord(
                {
                  runtimeAssetId: runtimeId,
                  hit: {
                    dataset: "sand3d-articraft",
                    entryId: runtimeId,
                    title,
                    family: title,
                    usdaPath: `${runtimeId}.usda`,
                    usdaBytes: Buffer.byteLength(usdaText, "utf8"),
                    nJoints: conversion.joints.length,
                    nParts: Math.max(1, conversion.joints.length + 1),
                    fScore: 0.92,
                    relevanceScore: 220,
                    license: "CC-BY-4.0",
                    datasetUrl: "local://custom-usda",
                    usdaDownloadUrl: "local://custom-usda",
                  },
                  conversion,
                  attribution: {
                    runtimeAssetId: runtimeId,
                    dataset: "sand3d-articraft",
                    entryId: runtimeId,
                    title,
                    license: "CC-BY-4.0",
                    citation: `Custom OpenUSD ("${title}")`,
                    sourceUrl: "local://custom-usda",
                  },
                },
                {
                  customId: typeof body.customId === "string" ? body.customId : undefined,
                  customTitleEn: typeof body.titleEn === "string" ? body.titleEn : title,
                  customTitleId: typeof body.titleId === "string" ? body.titleId : title,
                },
              );
              compiledRecords.push(pinned);
            } else {
              return sendJson(res, 400, { ok: false, error: `Unsupported import kind '${kind}'.` });
            }
          } catch (err) {
            return sendJson(res, 400, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }

          let latestManifest = loadWorkspaceAssetBankSync(workspaceDir).manifest;
          // Save in reverse order so item[0] ends up at index 0 of `bank-manifest.json`
          for (let i = compiledRecords.length - 1; i >= 0; i -= 1) {
            const rec = compiledRecords[i]!;
            latestManifest = saveEntryToWorkspaceAssetBankSync(
              workspaceDir,
              rec.entry,
              rec.glbBytes,
              rec.authoringSpec,
            );
            if (mirrorToMonorepoRoot) {
              saveEntryToWorkspaceAssetBankSync(
                rawRootAbs,
                rec.entry,
                rec.glbBytes,
                rec.authoringSpec,
              );
            }
          }
          registerCustomCatalogProps(latestManifest.entries.map((e) => e.catalogEntry));

          return sendJson(res, 200, {
            ok: true,
            resultKind,
            imported: compiledRecords.map((rec) => ({
              entry: rec.entry,
              glbBase64: Buffer.from(rec.glbBytes).toString("base64"),
              ...(rec.authoringSpec ? { authoringSpec: rec.authoringSpec } : {}),
              ...(rec.validation ? { validation: rec.validation } : {}),
            })),
            entries: latestManifest.entries,
          });
        }

        if (req.method === "POST" && pathname === "/__studio/api/render-stream/init") {
          mkdirSync(renderExportsDir, { recursive: true });
          const streamId = randomUUID();
          const partPath = path.join(renderExportsDir, `${streamId}.part.mp4`);
          const finalPath = path.join(renderExportsDir, `${streamId}.mp4`);
          const fd = openSync(partPath, "w+");
          activeBrowserRenderStreams.set(streamId, { fd, partPath, finalPath, maxEnd: 0 });
          return sendJson(res, 200, { ok: true, streamId });
        }

        if (req.method === "POST" && pathname === "/__studio/api/render-stream/chunk") {
          const streamId = String(req.headers["x-stream-id"] ?? "").trim();
          const holder = activeBrowserRenderStreams.get(streamId);
          if (!holder) {
            return sendJson(res, 404, { ok: false, error: "Unknown render streamId." });
          }
          const rawOffset = Number(req.headers["x-write-offset"] ?? "0");
          if (!Number.isSafeInteger(rawOffset) || rawOffset < 0 || rawOffset > 4 * 1024 * 1024 * 1024) {
            return sendJson(res, 400, { ok: false, error: "Invalid x-write-offset." });
          }
          const writeOffset = rawOffset;
          const buf = await readRawBody(req);
          writeSync(holder.fd, buf, 0, buf.byteLength, writeOffset);
          holder.maxEnd = Math.max(holder.maxEnd, writeOffset + buf.byteLength);
          return sendJson(res, 200, { ok: true, written: buf.byteLength });
        }

        if (req.method === "POST" && pathname === "/__studio/api/render-stream/finalize") {
          const body = await readJsonBody(req);
          const streamId = String(body.streamId ?? "").trim();
          const holder = activeBrowserRenderStreams.get(streamId);
          if (!holder) {
            return sendJson(res, 404, { ok: false, error: "Unknown render streamId." });
          }
          activeBrowserRenderStreams.delete(streamId);
          closeSync(holder.fd);
          renameSync(holder.partPath, holder.finalPath);
          const byteLength = statSync(holder.finalPath).size;
          completedBrowserRenderDownloads.set(streamId, holder.finalPath);
          const safeFileName =
            String(body.fileName ?? "film.mp4").replace(/[^a-zA-Z0-9._-]+/g, "-") || "film.mp4";
          return sendJson(res, 200, {
            ok: true,
            byteLength,
            downloadUrl: `/__studio/api/render-stream/download?id=${encodeURIComponent(streamId)}&filename=${encodeURIComponent(safeFileName)}`,
          });
        }

        if (req.method === "GET" && pathname === "/__studio/api/render-stream/download") {
          const streamId = (parsedUrl.searchParams.get("id") ?? "").trim();
          const fileName =
            (parsedUrl.searchParams.get("filename") ?? "film.mp4").replace(
              /[^a-zA-Z0-9._-]+/g,
              "-",
            ) || "film.mp4";
          const finalPath = completedBrowserRenderDownloads.get(streamId);
          if (!finalPath || !existsSync(finalPath)) {
            return sendJson(res, 404, { error: "Exported MP4 stream not found." });
          }
          const st = statSync(finalPath);
          setCommonHeaders(res);
          res.writeHead(200, {
            "Content-Type": "video/mp4",
            "Content-Length": String(st.size),
            "Content-Disposition": `attachment; filename="${fileName}"`,
            "Cache-Control": "no-store",
          });
          const rs = createReadStream(finalPath);
          rs.on("close", () => {
            completedBrowserRenderDownloads.delete(streamId);
            try {
              rmSync(finalPath, { force: true });
            } catch {
              // Ignore Windows handle settle delay
            }
          });
          rs.pipe(res);
          return;
        }

        if (req.method === "POST" && pathname === "/__studio/api/render-stream/abort") {
          const body = await readJsonBody(req);
          const streamId = String(body.streamId ?? "").trim();
          const holder = activeBrowserRenderStreams.get(streamId);
          if (holder) {
            activeBrowserRenderStreams.delete(streamId);
            try {
              closeSync(holder.fd);
            } catch {
              // Ignore already closed
            }
            try {
              rmSync(holder.partPath, { force: true });
            } catch {
              // Ignore cleanup delay
            }
          }
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === "POST" && pathname === "/__studio/api/asset-bank/remove") {
          const body = await readJsonBody(req);
          const id = String(body.id ?? "").trim();
          const nextManifest = removeEntryFromWorkspaceAssetBankSync(workspaceDir, id);
          const rawRootAbs = path.resolve(options.workspaceDir);
          if (
            rawRootAbs !== workspaceDir &&
            existsSync(path.join(rawRootAbs, "pnpm-workspace.yaml"))
          ) {
            removeEntryFromWorkspaceAssetBankSync(rawRootAbs, id);
          }
          clearCustomCatalogProps("local_bank");
          registerCustomCatalogProps(nextManifest.entries.map((e) => e.catalogEntry));
          return sendJson(res, 200, { ok: true, entries: nextManifest.entries });
        }

        return sendJson(res, 404, { error: "Unknown Studio RPC endpoint." });
      }

      // 2b. Pre-baked Showcase Voice WAV Static Fallback (`/showcase-audio/<slug>/<beat>.wav`)
      if (pathname.startsWith("/showcase-audio/")) {
        const parts = pathname.slice("/showcase-audio/".length).split("/");
        if (parts.length === 2 && SLUG_RX.test(parts[0]!) && /^[a-z0-9-]+\.wav$/.test(parts[1]!)) {
          const targetWav = path.join(showcaseAudioDir, parts[0]!, parts[1]!);
          if (existsSync(targetWav)) {
            setCommonHeaders(res);
            res.writeHead(200, { "Content-Type": "audio/wav" });
            res.end(readFileSync(targetWav));
            return;
          }
        }
        res.writeHead(404);
        res.end();
        return;
      }

      // 3. StylePack Preview Cards (`/__studio/previews/<id>.webp`)
      if (pathname.startsWith("/__studio/previews/")) {
        const fileName = path.basename(pathname);
        const target = path.join(stylePreviewsDir, fileName);
        if (existsSync(target)) {
          setCommonHeaders(res);
          res.writeHead(200, { "Content-Type": "image/webp" });
          res.end(readFileSync(target));
          return;
        }
        res.writeHead(404);
        res.end();
        return;
      }

      // 4. Serve Compiled Studio SPA (`dist/client/`) with Per-Boot Injected `<meta name="ms-csrf">`
      setCommonHeaders(res);
      const cleanRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      if (cleanRel.includes("..")) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const assetFile = path.resolve(clientDistDir, cleanRel);
      const clientDistPrefix = clientDistDir.endsWith(path.sep)
        ? clientDistDir
        : `${clientDistDir}${path.sep}`;
      if (
        assetFile.startsWith(clientDistPrefix) &&
        existsSync(assetFile) &&
        statSync(assetFile).isFile() &&
        cleanRel !== "index.html"
      ) {
        const headers: Record<string, string> = {
          "Content-Type": contentTypeForExt(path.extname(assetFile)),
        };
        if (cleanRel.startsWith("assets/")) {
          headers["Cache-Control"] = "public, max-age=31536000, immutable";
        }
        res.writeHead(200, headers);
        res.end(readFileSync(assetFile));
        return;
      }

      const indexHtmlPath = path.join(clientDistDir, "index.html");
      if (!existsSync(indexHtmlPath)) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Studio client bundle missing. Run `pnpm --filter @mehan-studio/studio build`.");
        return;
      }

      const html = readFileSync(indexHtmlPath, "utf8").replace("__MS_CSRF_TOKEN__", csrfSecret);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 4321, "127.0.0.1", () => resolve()),
  );
  boundPort = (server.address() as AddressInfo).port;

  return {
    server,
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}`,
    pairingKey: csrfSecret,
      close: () =>
        new Promise<void>((resolve) => {
          for (const holder of activeBrowserRenderStreams.values()) {
            try {
              closeSync(holder.fd);
            } catch {
              // Ignore already closed
            }
            try {
              rmSync(holder.partPath, { force: true });
            } catch {
              // Ignore Windows handle settle delay
            }
          }
          activeBrowserRenderStreams.clear();
          for (const finalPath of completedBrowserRenderDownloads.values()) {
            try {
              rmSync(finalPath, { force: true });
            } catch {
              // Ignore Windows handle settle delay
            }
          }
          completedBrowserRenderDownloads.clear();
          server.closeAllConnections();
          server.close(() => resolve());
        }),
  };
}
