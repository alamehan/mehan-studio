import type { StereoAudioBuffer } from "@mehan-studio/pipeline/browser";
import type { KokoroWorkerReply, KokoroWorkerRequest } from "../workers/kokoro.worker.js";

/**
 * Voices are made once and kept: Kokoro runs in a worker, and every voice is stored in Cache
 * Storage under its text, voice, language and speed, so playback, a reload and the export all
 * reuse it. A voice that fails is reported by the caller (never silently replaced).
 */

const VOICE_CACHE = "mehan-studio-voices-v1";
const KEY_BASE = "https://voices.mehan-studio.invalid/";

function voiceKey(req: Omit<KokoroWorkerRequest, "id">): string {
  const text = `${req.voiceId}|${req.lang}|${req.speed.toFixed(2)}|${req.rawScript}`;
  let a = 0x811c9dc5;
  let b = 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return `${KEY_BASE}${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}-${text.length}.pcm`;
}

async function readCached(key: string): Promise<StereoAudioBuffer | null> {
  if (typeof caches === "undefined") return null;
  try {
    const hit = await (await caches.open(VOICE_CACHE)).match(key);
    if (!hit) return null;
    const sampleRate = Number(hit.headers.get("x-sample-rate") ?? "24000");
    const pcm = new Float32Array(await hit.arrayBuffer());
    return { sampleRate, left: pcm, right: new Float32Array(pcm) };
  } catch {
    return null;
  }
}

async function writeCached(key: string, audio: StereoAudioBuffer): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const body = audio.left.slice().buffer;
    await (await caches.open(VOICE_CACHE)).put(
      key,
      new Response(body, { headers: { "content-type": "application/octet-stream", "x-sample-rate": String(audio.sampleRate) } }),
    );
  } catch {
    // Storage full or unavailable: the voice still plays from memory this session.
  }
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: StereoAudioBuffer) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../workers/kokoro.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (ev: MessageEvent<KokoroWorkerReply>) => {
    const r = ev.data;
    const p = pending.get(r.id);
    if (!p) return;
    pending.delete(r.id);
    if (r.ok) p.resolve({ sampleRate: r.sampleRate, left: r.pcm, right: new Float32Array(r.pcm) });
    else p.reject(new Error(r.error));
  };
  worker.onerror = (ev) => {
    const err = new Error(ev.message || "The voice worker stopped.");
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    worker = null;
  };
  return worker;
}

const inflight = new Map<string, Promise<StereoAudioBuffer>>();

/** A Kokoro voice for a line: from the cache, else made in the worker and cached. */
export function synthesizeVoice(req: Omit<KokoroWorkerRequest, "id">): Promise<StereoAudioBuffer> {
  const key = voiceKey(req);
  const running = inflight.get(key);
  if (running) return running;
  const task = (async () => {
    const cached = await readCached(key);
    if (cached) return cached;
    const audio = await new Promise<StereoAudioBuffer>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      getWorker().postMessage({ id, ...req } satisfies KokoroWorkerRequest);
    });
    await writeCached(key, audio);
    return audio;
  })();
  inflight.set(key, task);
  task.finally(() => inflight.delete(key)).catch(() => {});
  return task;
}
