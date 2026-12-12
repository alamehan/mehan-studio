/**
 * Turbo mode: the web app (GitHub Pages, or any allowed origin) pairs with `mstudio node` on the
 * owner's PC and hands it the heavy work. The film stays in the browser; Turbo receives a copy as
 * a `.mehan`, renders the Final MP4 with the PC's headless browser and hands the file back.
 *
 * Security (the node listens on 127.0.0.1 only):
 * - Cross-origin requests are accepted only from the configured origins (never `*`), and only on
 *   `/__studio/api/turbo/*`; every such request, reads included, must carry the pairing key
 *   (`X-Studio-Token`, compared in constant time).
 * - Chrome's Private Network Access preflight is answered for the allowed origins only.
 * - Imported films are re-validated (scene schema, slug, asset ids) and never overwrite a film:
 *   a clashing slug becomes `name-2`.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import type http from "node:http";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { cleanEngineTimings, decodeWavToStereo, saveEntryToWorkspaceAssetBankSync } from "@mehan-studio/pipeline";
import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import { type EdgeVoiceError, edgeVoiceAvailable, synthesizeEdgeVoice } from "./edgeVoice.js";

export type TurboRenderFn = (
  workspaceDir: string,
  slug: string,
  options: { quality: "final" | "draft"; signal: AbortSignal; onProgress: (done: number, total: number) => void },
) => Promise<{ mp4Path: string }>;

export interface TurboOptions {
  /** Origins allowed to pair, e.g. `https://owner.github.io`. Exact matches; `*` is refused. */
  allowedOrigins: readonly string[];
  /** Renders an episode of the workspace (provided by the CLI, which owns the renderer). */
  renderEpisode?: TurboRenderFn;
}

interface TurboJob {
  id: string;
  slug: string;
  quality: "final" | "draft";
  status: "running" | "done" | "failed" | "cancelled";
  done: number;
  total: number;
  startedAt: number;
  error?: string;
  mp4Path?: string;
  abort: AbortController;
}

const SLUG_RX = /^[a-z0-9][a-z0-9-]{0,79}$/;
const ASSET_ID_RX = /^[a-z0-9][a-z0-9-]{0,119}$/;
const MAX_IMPORT_BYTES = 256 * 1024 * 1024;

/** Validates `--allow-origin` values: exact https origins, or http on localhost for testing. */
export function normalizeTurboOrigins(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const r of raw) {
    const v = r.trim().replace(/\/+$/, "");
    if (!v) continue;
    if (v === "*" || v.includes("*")) throw new Error("Turbo refuses wildcard origins; name the site, e.g. https://owner.github.io");
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      throw new Error(`Not an origin: ${v}`);
    }
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new Error(`Turbo origins must be https (got ${v}).`);
    if (u.pathname !== "/" || u.search || u.hash) throw new Error(`Give the origin only, without a path: ${u.origin}`);
    out.push(u.origin);
  }
  return [...new Set(out)];
}

function readBinaryBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (c: Buffer) => {
      total += c.byteLength;
      if (total > limit) {
        reject(Object.assign(new Error("Project is too large for Turbo (256 MB)."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return readBinaryBody(req, 64 * 1024).then((b) => (b.byteLength ? (JSON.parse(b.toString("utf8")) as Record<string, unknown>) : {}));
}

function uniqueSlug(episodesDir: string, desired: string): string {
  if (!existsSync(path.join(episodesDir, desired))) return desired;
  for (let i = 2; i < 1000; i += 1) {
    const s = `${desired.slice(0, 74)}-${i}`;
    if (!existsSync(path.join(episodesDir, s))) return s;
  }
  throw new Error("No free film name.");
}

/** Writes a `.mehan` project into the workspace as a new episode folder; returns its slug. */
export function importMehanIntoWorkspace(workspaceDir: string, bytes: Uint8Array): { slug: string; importedAssets: number } {
  const isGzip = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse((isGzip ? gunzipSync(bytes) : Buffer.from(bytes)).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw Object.assign(new Error("Not a Mehan project file."), { status: 400 });
  }
  if (doc.format !== "mehan-project" || typeof doc.version !== "number" || doc.version > 1) {
    throw Object.assign(new Error("Not a Mehan project file (or a newer version)."), { status: 400 });
  }
  const ep = doc.episode as { slug?: unknown; history?: unknown[]; cursor?: unknown; storyBrief?: unknown; worldKit?: unknown; filmIntent?: unknown } | undefined;
  if (!ep || typeof ep.slug !== "string" || !SLUG_RX.test(ep.slug) || !Array.isArray(ep.history) || ep.history.length === 0) {
    throw Object.assign(new Error("Project file has no valid film inside."), { status: 400 });
  }
  const cursor = Number.isInteger(ep.cursor) && (ep.cursor as number) >= 1 && (ep.cursor as number) <= ep.history.length ? (ep.cursor as number) : ep.history.length;
  const parsed = SceneDocumentV1Schema.safeParse(ep.history[cursor - 1]);
  if (!parsed.success) throw Object.assign(new Error("The film's scene does not validate."), { status: 400 });

  const episodesDir = path.join(workspaceDir, "episodes");
  mkdirSync(episodesDir, { recursive: true });
  const slug = uniqueSlug(episodesDir, ep.slug);
  const epDir = path.join(episodesDir, slug);
  mkdirSync(epDir, { recursive: true });
  const scene = { ...parsed.data, episodeSlug: slug };
  writeFileSync(path.join(epDir, "scene.json"), `${JSON.stringify(scene, null, 2)}\n`, "utf8");
  const writeOpt = (name: string, value: unknown) => {
    if (value && typeof value === "object") writeFileSync(path.join(epDir, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  };
  writeOpt("00-film-intent.json", ep.filmIntent);
  writeOpt("01-story-brief.json", ep.storyBrief && typeof ep.storyBrief === "object" ? { ...(ep.storyBrief as object), episodeSlug: slug } : undefined);
  writeOpt("02-world-kit.json", ep.worldKit);

  // The film's made voices (Ardi, Gadis, Kokoro) with their word times: the render speaks exactly as previewed.
  const audioDir = path.join(epDir, "audio");
  for (const v of (Array.isArray(doc.voices) ? doc.voices : []).slice(0, 400)) {
    const voice = v as { beatId?: unknown; rawScript?: unknown; voiceId?: unknown; wavBase64?: unknown; words?: unknown };
    if (typeof voice.beatId !== "string" || !/^b\d{2,3}$/.test(voice.beatId) || typeof voice.wavBase64 !== "string") continue;
    const beat = scene.beats.find((b) => b.id === voice.beatId);
    if (!beat || beat.rawScript !== voice.rawScript) continue;
    const wav = Buffer.from(voice.wavBase64, "base64");
    try {
      decodeWavToStereo(new Uint8Array(wav));
    } catch {
      continue;
    }
    mkdirSync(audioDir, { recursive: true });
    writeFileSync(path.join(audioDir, `${voice.beatId}.wav`), wav);
    const words = cleanEngineTimings(voice.words);
    if (words.length > 0) {
      writeFileSync(
        path.join(audioDir, `${voice.beatId}.words.json`),
        `${JSON.stringify({ rawScript: beat.rawScript, voiceId: String(voice.voiceId ?? "").slice(0, 60), words })}\n`,
      );
    }
  }

  let importedAssets = 0;
  for (const a of Array.isArray(doc.assets) ? doc.assets : []) {
    const asset = a as { id?: unknown; entry?: { catalogEntry?: { id?: unknown } }; glbBase64?: unknown; authoringSpec?: unknown };
    if (typeof asset.id !== "string" || !ASSET_ID_RX.test(asset.id) || typeof asset.glbBase64 !== "string") continue;
    if (asset.entry?.catalogEntry?.id !== asset.id) continue;
    const glb = Buffer.from(asset.glbBase64, "base64");
    if (glb.byteLength < 20 || glb.readUInt32LE(0) !== 0x46546c67) continue;
    saveEntryToWorkspaceAssetBankSync(
      workspaceDir,
      asset.entry as never,
      glb,
      asset.authoringSpec && typeof asset.authoringSpec === "object" ? (asset.authoringSpec as Record<string, unknown>) : undefined,
    );
    importedAssets += 1;
  }
  return { slug, importedAssets };
}

export function createTurboNode(workspaceDir: string, options: TurboOptions) {
  const allowed = new Set(normalizeTurboOrigins(options.allowedOrigins));
  const jobs = new Map<string, TurboJob>();

  const publicJob = (j: TurboJob) => ({
    id: j.id,
    slug: j.slug,
    quality: j.quality,
    status: j.status,
    done: j.done,
    total: j.total,
    elapsedSec: Math.round((Date.now() - j.startedAt) / 1000),
    ...(j.error ? { error: j.error } : {}),
  });

  return {
    /** The allowed origin of this request, if it is a Turbo client. */
    originOf(req: http.IncomingMessage): string | null {
      const o = req.headers.origin;
      return typeof o === "string" && allowed.has(o) ? o : null;
    },

    /** CORS headers for an allowed origin (exact origin, never `*`). */
    applyCors(req: http.IncomingMessage, res: http.ServerResponse, origin: string): void {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Studio-Token");
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Content-Length");
      res.setHeader("Access-Control-Max-Age", "600");
      if (req.headers["access-control-request-private-network"] === "true") {
        res.setHeader("Access-Control-Allow-Private-Network", "true");
      }
    },

    /** Handles `/__studio/api/turbo/*`; returns false for any other path. */
    async handle(
      req: http.IncomingMessage,
      res: http.ServerResponse,
      pathname: string,
      url: URL,
      sendJson: (res: http.ServerResponse, status: number, body: unknown) => void,
    ): Promise<boolean> {
      if (!pathname.startsWith("/__studio/api/turbo/")) return false;
      const route = pathname.slice("/__studio/api/turbo/".length);
      try {
        if (req.method === "GET" && route === "status") {
          const running = [...jobs.values()].find((j) => j.status === "running");
          sendJson(res, 200, {
            ok: true,
            node: "mstudio-node",
            capabilities: ["import", ...(options.renderEpisode ? ["render"] : []), ...((await edgeVoiceAvailable()) ? ["voice"] : [])],
            ...(running ? { running: publicJob(running) } : {}),
          });
          return true;
        }
        if (req.method === "POST" && route === "voice") {
          const body = await readJson(req);
          try {
            const r = await synthesizeEdgeVoice(String(body.text ?? ""), String(body.voiceId ?? ""), typeof body.speed === "number" ? body.speed : undefined);
            sendJson(res, 200, { ok: true, ...r });
          } catch (err) {
            const e = err as EdgeVoiceError;
            sendJson(res, e.code === "invalid" ? 400 : e.code === "missing" ? 501 : 502, { ok: false, code: e.code ?? "failed", error: e.message });
          }
          return true;
        }
        if (req.method === "POST" && route === "import") {
          const body = await readBinaryBody(req, MAX_IMPORT_BYTES);
          const r = importMehanIntoWorkspace(workspaceDir, body);
          sendJson(res, 200, { ok: true, ...r });
          return true;
        }
        if (req.method === "POST" && route === "render") {
          if (!options.renderEpisode) {
            sendJson(res, 501, { ok: false, error: "This node cannot render." });
            return true;
          }
          const body = await readJson(req);
          const slug = String(body.slug ?? "");
          const quality = body.quality === "draft" ? "draft" : "final";
          if (!SLUG_RX.test(slug) || !existsSync(path.join(workspaceDir, "episodes", slug, "scene.json"))) {
            sendJson(res, 404, { ok: false, error: "No such film on this node (import it first)." });
            return true;
          }
          if ([...jobs.values()].some((j) => j.status === "running")) {
            sendJson(res, 409, { ok: false, error: "This node is already rendering a film." });
            return true;
          }
          const job: TurboJob = { id: randomUUID(), slug, quality, status: "running", done: 0, total: 0, startedAt: Date.now(), abort: new AbortController() };
          jobs.set(job.id, job);
          void options
            .renderEpisode(workspaceDir, slug, {
              quality,
              signal: job.abort.signal,
              onProgress: (done, total) => {
                job.done = done;
                job.total = total;
              },
            })
            .then((r) => {
              job.status = "done";
              job.mp4Path = r.mp4Path;
              job.done = job.total;
            })
            .catch((err: unknown) => {
              job.status = job.abort.signal.aborted ? "cancelled" : "failed";
              job.error = err instanceof Error ? err.message : String(err);
            });
          sendJson(res, 202, { ok: true, job: publicJob(job) });
          return true;
        }
        const job = jobs.get(String(url.searchParams.get("id") ?? ""));
        if (req.method === "GET" && route === "job") {
          if (!job) sendJson(res, 404, { ok: false, error: "No such render." });
          else sendJson(res, 200, { ok: true, job: publicJob(job) });
          return true;
        }
        if (req.method === "POST" && route === "cancel") {
          const target = jobs.get(String((await readJson(req)).id ?? ""));
          if (!target) sendJson(res, 404, { ok: false, error: "No such render." });
          else {
            target.abort.abort();
            sendJson(res, 200, { ok: true });
          }
          return true;
        }
        if (req.method === "GET" && route === "download") {
          if (!job || job.status !== "done" || !job.mp4Path || !existsSync(job.mp4Path)) {
            sendJson(res, 404, { ok: false, error: "The render is not finished." });
            return true;
          }
          res.writeHead(200, {
            "Content-Type": "video/mp4",
            "Content-Length": String(statSync(job.mp4Path).size),
            "Content-Disposition": `attachment; filename="${job.slug}.mp4"`,
          });
          createReadStream(job.mp4Path).pipe(res);
          return true;
        }
        sendJson(res, 404, { ok: false, error: "Unknown Turbo route." });
        return true;
      } catch (err) {
        const status = (err as { status?: number }).status ?? 500;
        sendJson(res, status, { ok: false, error: err instanceof Error ? err.message : String(err) });
        return true;
      }
    },
  };
}
