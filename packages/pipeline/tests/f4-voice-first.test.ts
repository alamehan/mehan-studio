/**
 * F4 voice first: Indonesian lines get the Owner's Edge voices (Ardi, Gadis), each character keeps
 * its voice, and captions sit on the times the voice engine reported (drift ≤ 40 ms).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeCaptionChunks } from "@mehan-studio/engine";
import { describe, expect, it } from "vitest";
import { alignEpisodeBeats } from "../src/align/ViterbiAligner.js";
import { buildFilm, filmOptionsFromBody } from "../src/compiler/FilmService.js";
import { alignSpokenToEngineTimings, type EngineWordTiming, selectVoiceForBeat } from "../src/tts/voiceCast.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, Record<string, unknown>>;

function idFilm(extra: Record<string, unknown> = {}) {
  const intent = {
    ...corpus["kitchen-day"]!,
    lang: "id",
    cast: [
      { id: "raka", name: "Raka", role: "baker", look: "main", voice: "laki-laki" },
      { id: "sari", name: "Sari", role: "friend", look: "alamehan_npc" },
    ],
    ...extra,
  };
  const res = buildFilm({ slug: "suara-id", intent });
  if (!res.ok) throw new Error("film refused");
  return res.film.scene;
}

describe("voice cast", () => {
  it("speaks Indonesian with Ardi and Gadis, English with Kokoro", () => {
    const scene = idFilm();
    expect(scene.cast[0]?.voiceProfileId).toBe("male");
    expect(selectVoiceForBeat(scene, { speaker: "narrator" })).toEqual({ engine: "edge", voiceId: "id-ID-ArdiNeural" });
    expect(selectVoiceForBeat(scene, { speaker: `actor:${scene.cast[0]!.id}` }).voiceId).toBe("id-ID-ArdiNeural");
    expect(selectVoiceForBeat(scene, { speaker: `actor:${scene.cast[1]!.id}` }).voiceId).toBe("id-ID-GadisNeural");
    expect(selectVoiceForBeat({ ...scene, narratorVoiceId: "id-ID-GadisNeural" }, { speaker: "narrator" }).voiceId).toBe("id-ID-GadisNeural");
    expect(selectVoiceForBeat({ ...scene, episodeLang: "en" }, { speaker: "narrator" }).engine).toBe("kokoro");
  });

  it("takes the narrator voice from the request and keeps it on a re-build", () => {
    expect(filmOptionsFromBody({ narratorVoiceId: "id-ID-GadisNeural" }).narratorVoiceId).toBe("id-ID-GadisNeural");
    expect(filmOptionsFromBody({ narratorVoiceId: "x; rm" }).narratorVoiceId).toBeUndefined();
    const first = buildFilm({ slug: "suara-id", intent: { ...corpus["kitchen-day"]!, lang: "id" }, narratorVoiceId: "id-ID-GadisNeural" });
    if (!first.ok) throw new Error("film refused");
    const again = buildFilm({ slug: "suara-id", intent: { ...corpus["kitchen-day"]!, lang: "id" }, baseScene: first.film.scene });
    if (!again.ok) throw new Error("film refused");
    expect(again.film.scene.narratorVoiceId).toBe("id-ID-GadisNeural");
  });
});

describe("music and sound effects", () => {
  it("takes a music pack, no music or no sound effects from the request", () => {
    expect(filmOptionsFromBody({ musicPackId: "none", autoSfx: false })).toMatchObject({ musicPackId: "none", autoSfx: false });
    expect(filmOptionsFromBody({ musicPackId: "Bad Pack!" }).musicPackId).toBeUndefined();
    const r = buildFilm({ slug: "tanpa-musik", intent: { ...corpus["kitchen-day"]! }, musicPackId: "none", autoSfx: false });
    if (!r.ok) throw new Error("film refused");
    expect(r.film.scene.music).toMatchObject({ stemPackId: "none", autoSfx: false });
  });
});

describe("engine word timings", () => {
  it("uses matching words exactly and shares a differing run by length", () => {
    const eng: EngineWordTiming[] = [
      { text: "Pada", startSec: 0.1, endSec: 0.3 },
      { text: "tahun", startSec: 0.32, endSec: 0.6 },
      { text: "1969,", startSec: 0.62, endSec: 2.0 },
      { text: "manusia", startSec: 2.1, endSec: 2.6 },
    ];
    const out = alignSpokenToEngineTimings(["Pada", "tahun", "seribu", "sembilan", "ratus", "manusia"], eng, 10);
    expect(out.map((w) => w.word)).toEqual(["Pada", "tahun", "seribu", "sembilan", "ratus", "manusia"]);
    expect(out[0]).toMatchObject({ startSec: 10.1, endSec: 10.3 });
    expect(out[2]!.startSec).toBeCloseTo(10.62, 3);
    expect(out[4]!.endSec).toBeCloseTo(12.0, 3);
    expect(out[5]).toMatchObject({ startSec: 12.1, endSec: 12.6 });
  });

  it("keeps captions within 40 ms of the voice", () => {
    const scene = idFilm();
    const sr = 24000;
    const beatAudios = new Map();
    const beatTimings = new Map<string, EngineWordTiming[]>();
    const truth = new Map<string, EngineWordTiming[]>();
    for (const beat of scene.beats) {
      const words = beat.rawScript.split(/\s+/).filter(Boolean);
      let t = 0.15;
      const timings = words.map((w) => {
        const d = 0.12 + 0.05 * w.replace(/[^\p{L}\p{N}]/gu, "").length;
        const x = { text: w.replace(/[.,!?;:]+$/, ""), startSec: t, endSec: t + d };
        t += d + 0.07;
        return x;
      });
      const len = Math.ceil((t + 0.3) * sr);
      beatAudios.set(beat.id, { sampleRate: sr, left: new Float32Array(len), right: new Float32Array(len) });
      beatTimings.set(beat.id, timings);
      truth.set(beat.id, timings);
    }
    const { wordMap } = alignEpisodeBeats({ scene, beatAudios, beatTimings });
    let worst = 0;
    for (const beat of wordMap.beats) {
      const t = truth.get(beat.beatId)!;
      beat.words.forEach((w, k) => {
        if (t[k]) worst = Math.max(worst, Math.abs(w.startSec - (beat.startSec + t[k]!.startSec)));
      });
    }
    const chunks = computeCaptionChunks(wordMap, { canvasFormat: "9:16" });
    for (const c of chunks) {
      const beat = wordMap.beats.find((b) => b.words.some((w) => Math.abs(w.startSec - c.startSec) < 1e-6));
      expect(beat, `caption at ${c.startSec}s starts on a spoken word`).toBeTruthy();
    }
    expect(worst * 1000).toBeLessThanOrEqual(40);
  });
});
