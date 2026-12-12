import { estimateWordTimings, voicedSpan } from "@mehan-studio/pipeline/browser";
import { describe, expect, it } from "vitest";
import { decodeGeminiAudio, makeGeminiVoice } from "../src/audio/geminiVoice.js";

/** Indonesian voices on the web through Gemini TTS: request, audio, word times, errors. */

const RATE = 24000;
/** Tone bursts (speech-like energy) separated by silences: [seconds of voice, seconds of pause]... */
function speechLike(parts: Array<[number, number]>, lead = 0.3): Float32Array {
  const total = lead + parts.reduce((s, [v, p]) => s + v + p, 0) + 0.3;
  const pcm = new Float32Array(Math.round(total * RATE));
  let t = lead;
  for (const [v, p] of parts) {
    const a = Math.round(t * RATE);
    for (let i = 0; i < v * RATE; i += 1) pcm[a + i] = 0.4 * Math.sin((2 * Math.PI * 180 * i) / RATE) * (0.6 + 0.4 * Math.sin(i / 900));
    t += v + p;
  }
  return pcm;
}

function wav(pcm: Float32Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length * 2);
  const v = new DataView(out.buffer);
  const s = (o: number, x: string) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); s(8, "WAVE"); s(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.round(x * 32767), true));
  return out;
}
const b64 = (u8: Uint8Array) => Buffer.from(u8).toString("base64");
const KEY = "AIzaTESTKEY-not-real-123456";

describe("word times read from the audio", () => {
  it("phrase breaks land on the pauses; words follow their syllables", () => {
    const pcm = speechLike([[1.2, 0.4], [0.9, 0]]);
    const words = estimateWordTimings("Kereta melaju pelan, lalu berhenti.", pcm, RATE);
    expect(words.map((w) => w.text)).toEqual(["Kereta", "melaju", "pelan,", "lalu", "berhenti."]);
    const span = voicedSpan(pcm, RATE);
    expect(words[0]!.startSec).toBeCloseTo(span.startSec, 1);
    expect(span.startSec).toBeGreaterThan(0.2);
    // "pelan," ends where the pause starts (0.3 + 1.2 = 1.5 s), "lalu" starts after it (1.9 s).
    expect(words[2]!.endSec).toBeGreaterThan(1.4);
    expect(words[2]!.endSec).toBeLessThan(1.6);
    expect(words[3]!.startSec).toBeGreaterThan(1.8);
    expect(words[3]!.startSec).toBeLessThan(2.0);
    for (let i = 1; i < words.length; i += 1) expect(words[i]!.startSec).toBeGreaterThanOrEqual(words[i - 1]!.endSec - 1e-6);
  });
});

describe("Gemini voice client", () => {
  const pcm = speechLike([[1.0, 0]]);

  it("asks Gemini TTS for the mapped voice with the key in a header, and decodes the WAV", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const v = await makeGeminiVoice("Halo semua.", "id-ID-GadisNeural", KEY, async (url, init) => {
      calls.push({ url, init: init! });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: b64(wav(pcm)), mimeType: "audio/wav" } }] } }] }));
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain("gemini-3.8-flash-tts:generateContent");
    expect(calls[0]!.url).not.toContain(KEY);
    expect((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(body.generationConfig.speechConfig.voiceConfig.voice).toBe("Aoede");
    expect(body.contents[0].parts[0].text).toBe("Halo semua.");
    // Leading silence trimmed to about 80 ms; word times inside the voice.
    expect(v.audio.left.length / RATE).toBeLessThan(1.3);
    expect(v.words.map((w) => w.text)).toEqual(["Halo", "semua."]);
  });

  it("raw 16-bit PCM is read too", () => {
    const a = decodeGeminiAudio(wav(pcm).slice(44), "audio/L16;codec=pcm;rate=24000");
    expect(a.sampleRate).toBe(24000);
    expect(a.left.length).toBe(pcm.length);
  });

  it("an older voice field and the lite model are tried before giving up; the key never shows", async () => {
    const seen: string[] = [];
    const v = await makeGeminiVoice("Coba lagi.", "id-ID-ArdiNeural", KEY, async (url, init) => {
      const body = JSON.parse(String(init!.body));
      const legacy = Boolean(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig);
      seen.push(`${url.includes("lite") ? "lite" : "flash"}:${legacy ? "legacy" : "voice"}`);
      if (!url.includes("lite")) return new Response(JSON.stringify({ error: { message: `quota for key=${KEY}` } }), { status: 429 });
      if (!legacy) return new Response(`bad field (key ${KEY})`, { status: 400 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: b64(wav(pcm)) } }] } }] }));
    });
    expect(seen).toEqual(["flash:voice", "lite:voice", "lite:legacy"]);
    expect(v.words).toHaveLength(2);

    const err = await makeGeminiVoice("Gagal.", "id-ID-ArdiNeural", KEY, async () => new Response(`nope ${KEY}`, { status: 500 })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(KEY);
    const auth = await makeGeminiVoice("Gagal.", "id-ID-ArdiNeural", KEY, async () => new Response("", { status: 403 })).catch((e: Error) => e);
    expect((auth as Error).message).toMatch(/refused/);
  });
});
