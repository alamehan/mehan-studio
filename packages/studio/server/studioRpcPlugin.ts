import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignEpisodeBeats,
  assertVoiceboxModelCommercialSafe,
  buildFlagshipShowcaseTemplates,
  buildInstantSceneFromPrompt,
  decodeWavToStereo,
  runAstGate,
  runMathSafeZoneLinter,
  runRetentionGate,
  synthesizeDeterministicDraftSpeech,
} from "@mehan-studio/pipeline";
import {
  ActiveContextSchema,
  ChannelBrandSchema,
  computeSceneSha256,
  type EpisodeWordMap,
  EpisodeWordMapSchema,
  LockedPathError,
  normalizeScenePath,
  patchSceneDocument,
  SceneConflictError,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type ScenePatchOperation,
  SelectionDocumentSchema,
} from "@mehan-studio/schema";
import { BUILTIN_STYLE_PACKS } from "@mehan-studio/styles";
import { probeAntigravityBridge, triggerAntigravityFilmBuild } from "./agyBridge.js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));

function resolveStudioAssetDirs(): { clientDistDir: string; stylePreviewsDir: string } {
  // 1. Standalone commercial bundle layout (`.mehan-studio/bin/mstudio.mjs` -> `../packages/...`)
  const bundledRoot = path.resolve(serverDir, "..");
  const bundledClient = path.join(bundledRoot, "packages", "studio", "dist", "client");
  if (existsSync(bundledClient)) {
    return {
      clientDistDir: bundledClient,
      stylePreviewsDir: path.join(bundledRoot, "packages", "styles", "previews"),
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
  };
}

const SLUG_RX = /^[a-z0-9-]+$/;

export interface UndoMeta {
  cursor: number;
  count: number;
}

export interface RunningStudioServer {
  server: http.Server;
  url: string;
  port: number;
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

function resolveBeatAudioForStudio(epDir: string, beat: SceneDocumentV1["beats"][number]) {
  if (beat.recordedAudioPath) {
    const audioPath = path.resolve(epDir, beat.recordedAudioPath);
    if (audioPath.startsWith(epDir + path.sep) && existsSync(audioPath) && audioPath.endsWith(".wav")) {
      return decodeWavToStereo(readFileSync(audioPath));
    }
  }
  return synthesizeDeterministicDraftSpeech({ rawScript: beat.rawScript });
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
      if (total > 4 * 1024 * 1024) {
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
    for (const epEntry of readdirSync(path.join(monorepoStarter, "episodes"), {
      withFileTypes: true,
    })) {
      if (!epEntry.isDirectory()) continue;
      const dstEp = path.join(devSandbox, "episodes", epEntry.name);
      if (!existsSync(dstEp)) {
        cpSync(path.join(monorepoStarter, "episodes", epEntry.name), dstEp, { recursive: true });
      }
    }
    return devSandbox;
  }

  mkdirSync(directEpisodes, { recursive: true });
  for (const tpl of buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: false })) {
    const epDir = path.join(directEpisodes, tpl.slug);
    mkdirSync(epDir, { recursive: true });
    writeFileSync(path.join(epDir, "script.md"), tpl.scriptMd, "utf8");
    writeFileSync(path.join(epDir, "scene.json"), `${JSON.stringify(tpl.scene, null, 2)}\n`, "utf8");
  }
  return abs;
}

export async function startStudioServer(options: {
  workspaceDir: string;
  port?: number;
  voiceboxUpstreamUrl?: string;
}): Promise<RunningStudioServer> {
  const workspaceDir = resolveEffectiveStudioWorkspace(options.workspaceDir);
  const voiceboxBase = options.voiceboxUpstreamUrl ?? "http://127.0.0.1:8123";
  const csrfSecret = randomBytes(32).toString("hex");
  const csrfBuf = Buffer.from(csrfSecret, "utf8");
  const { clientDistDir, stylePreviewsDir } = resolveStudioAssetDirs();

  const setCommonHeaders = (res: http.ServerResponse) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  };

  const sendJson = (res: http.ServerResponse, status: number, body: unknown) => {
    setCommonHeaders(res);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  let boundPort = options.port ?? 4321;

  const verifyMutatingSecurity = (req: http.IncomingMessage): string | null => {
    const origin = req.headers.origin;
    if (origin) {
      const allowedA = `http://127.0.0.1:${boundPort}`;
      const allowedB = `http://localhost:${boundPort}`;
      if (origin !== allowedA && origin !== allowedB) {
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

        if (req.method === "GET" && pathname === "/__studio/api/state") {
          const episodesDir = path.join(workspaceDir, "episodes");
          const slugs = existsSync(episodesDir)
            ? readdirSync(episodesDir, { withFileTypes: true })
                .filter((d) => d.isDirectory() && existsSync(path.join(episodesDir, d.name, "scene.json")))
                .map((d) => d.name)
                .sort((a, b) => a.localeCompare(b))
            : [];

          const requestedSlug = parsedUrl.searchParams.get("slug") ?? slugs[0] ?? "";
          if (requestedSlug && !safeEpisodeDir(workspaceDir, requestedSlug)) {
            return sendJson(res, 403, { error: "Path traversal rejected." });
          }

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
            wordMap = ensureWordMapForEpisode(epDir, activeScene);
            historyMeta = readHistoryMeta(epDir);

            const sp = runMathSafeZoneLinter(activeScene, wordMap);
            const rt = runRetentionGate(activeScene, wordMap);
            const allDiags = [...sp.diagnostics, ...rt.diagnostics];
            lintSummary = {
              ok: sp.ok && rt.ok,
              errorCount: allDiags.filter((d) => d.severity === "error").length,
              warnCount: allDiags.filter((d) => d.severity === "warn").length,
            };
          }

          const channelBrandPath = path.join(workspaceDir, "channel-brand.json");
          const channelBrand = existsSync(channelBrandPath)
            ? ChannelBrandSchema.parse(JSON.parse(readFileSync(channelBrandPath, "utf8")))
            : ChannelBrandSchema.parse({ schemaVersion: 1, channelName: "Mehan Studio" });

          const agyStatus = await probeAntigravityBridge(workspaceDir);

          return sendJson(res, 200, {
            episodes: slugs,
            activeSlug: requestedSlug,
            scene: activeScene,
            baseSha256: activeSha256,
            wordMap,
            historyMeta,
            lintSummary,
            channelBrand,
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
              (op) => op.path === "beats" || op.path.startsWith("beats.") || op.path === "durationMode",
            );
            const historyMeta = pushUndoSnapshotAndWriteScene(epDir, patched.document);
            const wordMap = ensureWordMapForEpisode(epDir, patched.document, touchesTiming);
            return sendJson(res, 200, {
              scene: patched.document,
              baseSha256: patched.nextSha256,
              historyMeta,
              wordMap,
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
          const dir = pathname.endsWith("/undo") ? "undo" : "redo";
          const out = stepUndoRedo(epDir, dir);
          const wordMap = ensureWordMapForEpisode(epDir, out.scene, true);
          return sendJson(res, 200, {
            scene: out.scene,
            baseSha256: out.sha256,
            historyMeta: out.meta,
            wordMap,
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

          const historyMeta = pushUndoSnapshotAndWriteScene(epDir, nextDoc);
          const wordMap = ensureWordMapForEpisode(epDir, nextDoc, true);

          return sendJson(res, 200, {
            scene: nextDoc,
            baseSha256: computeSceneSha256(nextDoc),
            historyMeta,
            wordMap,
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

          const baseBuilt = buildInstantSceneFromPrompt({
            episodeSlug: slug,
            prompt,
            preferredStyleId,
          });
          const newScene = requestedFormat
            ? { ...baseBuilt, canvasFormat: requestedFormat }
            : baseBuilt;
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
          const result = await triggerAntigravityFilmBuild({
            workspaceDir,
            episodeSlug: slug,
            prompt: promptText,
            autopilot: Boolean(body.autopilot),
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
            let nextDoc = buildInstantSceneFromPrompt({
              episodeSlug: slug,
              prompt: promptText,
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
            const historyMeta = pushUndoSnapshotAndWriteScene(epDir, nextDoc);
            const wordMap = ensureWordMapForEpisode(epDir, nextDoc, true);
            return sendJson(res, 200, {
              ...result,
              scene: nextDoc,
              baseSha256: computeSceneSha256(nextDoc),
              historyMeta,
              wordMap,
            });
          }

          return sendJson(res, 200, result);
        }

        return sendJson(res, 404, { error: "Unknown Studio RPC endpoint." });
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
      if (
        assetFile.startsWith(clientDistDir) &&
        existsSync(assetFile) &&
        statSync(assetFile).isFile() &&
        cleanRel !== "index.html"
      ) {
        res.writeHead(200, { "Content-Type": contentTypeForExt(path.extname(assetFile)) });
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
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
