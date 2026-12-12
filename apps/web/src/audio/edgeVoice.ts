import type { EngineWordTiming, StereoAudioBuffer } from "@mehan-studio/pipeline/browser";
import { isStaticWebStudioMode, studioPostJson } from "../security/studioRpcClient.js";
import { getTurboPairing, TurboClient } from "../security/turboClient.js";

/**
 * Indonesian voices (Ardi, Gadis) are Microsoft Edge neural voices. Browsers cannot reach that
 * service, so they are made on the Owner's PC: the local studio server, or a paired Turbo node
 * (`mstudio node`). The MP3 is decoded here and kept with its word times in Cache Storage, so
 * playback, a reload and the export reuse the same voice and captions follow it exactly.
 */

/** No PC is connected (static site without a paired node): the line needs the PC for this voice. */
export class VoiceNeedsPcError extends Error {
  constructor() {
    super("Ardi and Gadis are made on your PC: run `mstudio node` and pair it.");
    this.name = "VoiceNeedsPcError";
  }
}

export interface EdgeVoice {
  audio: StereoAudioBuffer;
  words: EngineWordTiming[];
}

const CACHE = "mehan-studio-voices-v1";
const BASE = "https://voices.mehan-studio.invalid/edge/";
const SAMPLE_RATE = 24000;

function keyOf(text: string, voiceId: string, speed: number): string {
  const t = `${voiceId}|${speed.toFixed(2)}|${text}`;
  let a = 0x811c9dc5;
  let b = 0x5bd1e995;
  for (let i = 0; i < t.length; i += 1) {
    const c = t.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return `${BASE}${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}-${t.length}`;
}

async function readCached(key: string): Promise<EdgeVoice | null> {
  if (typeof caches === "undefined") return null;
  try {
    const c = await caches.open(CACHE);
    const [pcm, words] = await Promise.all([c.match(`${key}.pcm`), c.match(`${key}.json`)]);
    if (!pcm || !words) return null;
    const left = new Float32Array(await pcm.arrayBuffer());
    return { audio: { sampleRate: Number(pcm.headers.get("x-sample-rate") ?? SAMPLE_RATE), left, right: new Float32Array(left) }, words: (await words.json()) as EngineWordTiming[] };
  } catch {
    return null;
  }
}

async function writeCached(key: string, v: EdgeVoice): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const c = await caches.open(CACHE);
    await c.put(`${key}.pcm`, new Response(v.audio.left.slice().buffer, { headers: { "x-sample-rate": String(v.audio.sampleRate) } }));
    await c.put(`${key}.json`, new Response(JSON.stringify(v.words), { headers: { "content-type": "application/json" } }));
  } catch {
    // Storage full: the voice still plays from memory this session.
  }
}

async function decodeMp3(b64: string): Promise<StereoAudioBuffer> {
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  const buf = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(bytes.buffer);
  const left = new Float32Array(buf.getChannelData(0));
  return { sampleRate: buf.sampleRate, left, right: new Float32Array(left) };
}

const inflight = new Map<string, Promise<EdgeVoice>>();

/** An Indonesian line in Ardi's or Gadis's voice with its word times (cached). */
export function makeEdgeVoice(text: string, voiceId: string, speed = 1): Promise<EdgeVoice> {
  const key = keyOf(text, voiceId, speed);
  const running = inflight.get(key);
  if (running) return running;
  const task = (async () => {
    const hit = await readCached(key);
    if (hit) return hit;
    let r: { mp3Base64: string; words: EngineWordTiming[] };
    if (!isStaticWebStudioMode) {
      r = await studioPostJson("/__studio/api/episode/edge-voice", { text, voiceId, speed });
    } else {
      const pairing = getTurboPairing();
      if (!pairing) throw new VoiceNeedsPcError();
      r = await new TurboClient(pairing).voice(text, voiceId, speed);
    }
    const v: EdgeVoice = { audio: await decodeMp3(r.mp3Base64), words: r.words };
    await writeCached(key, v);
    return v;
  })();
  inflight.set(key, task);
  task.finally(() => inflight.delete(key)).catch(() => {});
  return task;
}
