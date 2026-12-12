import { decodeWavToStereo, estimateWordTimings, type StereoAudioBuffer } from "@mehan-studio/pipeline/browser";
import { scrubSecret } from "../ai/aiProviders.js";
import type { EdgeVoice } from "./edgeVoice.js";

/**
 * Indonesian voices on the static site, with no PC: Gemini TTS called from this browser with the
 * Owner's own Gemini key (Settings › Voice & AI). The key never leaves this device except to
 * Google, is never logged, and is scrubbed from every error. Each voice is cached in Cache
 * Storage under its text and voice, so playback, a reload and the export reuse it.
 *
 * Gemini gives no word times; they are read from the audio (phrase breaks matched to pauses).
 */

/** Ardi (male) and Gadis (female) map to Gemini's prebuilt voices. */
export const GEMINI_VOICE_FOR: Record<string, string> = {
  "id-ID-ArdiNeural": "Charon",
  "id-ID-GadisNeural": "Aoede",
};
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"] as const;
const STYLE = "a warm, clear documentary narrator speaking natural Indonesian at a steady pace";

const CACHE = "mehan-studio-voices-v1";
const BASE = "https://voices.mehan-studio.invalid/gemini/";

export class GeminiVoiceError extends Error {
  constructor(
    message: string,
    readonly kind: "auth" | "quota" | "network" | "bad_response",
  ) {
    super(message);
    this.name = "GeminiVoiceError";
  }
}

function keyOf(text: string, voice: string): string {
  const t = `${voice}|${text}`;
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
    return { audio: { sampleRate: Number(pcm.headers.get("x-sample-rate") ?? 24000), left, right: new Float32Array(left) }, words: await words.json() };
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

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** WAV (the unary default) or headerless 16-bit PCM (L16), mono 24 kHz unless the type says. */
export function decodeGeminiAudio(bytes: Uint8Array, mimeType = ""): StereoAudioBuffer {
  const riff = bytes.length > 12 && String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!) === "RIFF";
  if (riff) return decodeWavToStereo(bytes);
  const rate = Number(/rate=(\d+)/i.exec(mimeType)?.[1] ?? 24000);
  const n = Math.floor(bytes.length / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
  const left = new Float32Array(n);
  for (let i = 0; i < n; i += 1) left[i] = view.getInt16(i * 2, true) / 32768;
  return { sampleRate: rate, left, right: new Float32Array(left) };
}

/** Silence before and after the voice is cut (keeping 80 ms), so lines sit where they are timed. */
function trimSilence(audio: StereoAudioBuffer): StereoAudioBuffer {
  const pcm = audio.left;
  const thr = 0.008;
  let a = 0;
  while (a < pcm.length && Math.abs(pcm[a]!) < thr) a += 1;
  let b = pcm.length - 1;
  while (b > a && Math.abs(pcm[b]!) < thr) b -= 1;
  const pad = Math.round(audio.sampleRate * 0.08);
  const s = Math.max(0, a - pad);
  const e = Math.min(pcm.length, b + pad);
  const left = pcm.slice(s, e);
  return { sampleRate: audio.sampleRate, left, right: new Float32Array(left) };
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function callGemini(model: string, text: string, voice: string, apiKey: string, fetchImpl: FetchLike, legacyVoiceField: boolean): Promise<Response> {
  const voiceConfig = legacyVoiceField ? { prebuiltVoiceConfig: { voiceName: voice } } : { voice };
  return fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text, speech_metadata: { style: STYLE } }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig } },
    }),
  });
}

/** An Indonesian line spoken by Gemini, with word times; cached. */
export async function makeGeminiVoice(text: string, voiceId: string, apiKey: string, fetchImpl: FetchLike = (i, init) => fetch(i, init)): Promise<EdgeVoice> {
  const voice = GEMINI_VOICE_FOR[voiceId] ?? "Charon";
  const key = keyOf(text, voice);
  const cached = await readCached(key);
  if (cached) return cached;

  let lastError: GeminiVoiceError | null = null;
  for (const model of MODELS) {
    for (const legacy of [false, true]) {
      let res: Response;
      try {
        res = await callGemini(model, text, voice, apiKey, fetchImpl, legacy);
      } catch {
        throw new GeminiVoiceError("Could not reach Gemini. Check your connection.", "network");
      }
      if (res.status === 401 || res.status === 403) throw new GeminiVoiceError("The Gemini key was refused.", "auth");
      if (!res.ok) {
        const detail = scrubSecret((await res.text().catch(() => "")).slice(0, 300), apiKey);
        if (res.status === 429) {
          lastError = new GeminiVoiceError("The free Gemini voice quota is used up for now; try again later.", "quota");
          break; // the next model has its own quota
        }
        // A request shape this model does not take: try the older voice field, then the next model.
        lastError = new GeminiVoiceError(`Gemini could not make the voice (${res.status}${detail ? `: ${detail}` : ""}).`, "bad_response");
        continue;
      }
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }> };
      const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!part?.data) {
        lastError = new GeminiVoiceError("Gemini answered without audio.", "bad_response");
        continue;
      }
      const audio = trimSilence(decodeGeminiAudio(base64ToBytes(part.data), part.mimeType ?? ""));
      if (audio.left.length < audio.sampleRate * 0.2) {
        lastError = new GeminiVoiceError("Gemini returned an empty voice.", "bad_response");
        continue;
      }
      const v: EdgeVoice = { audio, words: estimateWordTimings(text, audio.left, audio.sampleRate) };
      await writeCached(key, v);
      return v;
    }
  }
  throw lastError ?? new GeminiVoiceError("Gemini could not make the voice.", "bad_response");
}
