import type { AlignedSpokenWord, SceneDocumentV1 } from "@mehan-studio/schema";
import { selectKokoroVoiceForBeat } from "./kokoroVoices.js";

/**
 * Who speaks with which voice. Indonesian lines use Microsoft Edge neural voices (Ardi, Gadis),
 * chosen by the Owner in the F4 listening bake-off; they are made on the Owner's PC (the browser
 * cannot reach that service) and come with exact per-word timings. English lines use Kokoro.
 */
export type VoiceEngine = "edge" | "kokoro";

export interface VoiceChoice {
  engine: VoiceEngine;
  voiceId: string;
}

export const EDGE_ID_VOICES = [
  { id: "id-ID-ArdiNeural", labelEn: "Ardi (male)", labelId: "Ardi (cowok)", gender: "male" },
  { id: "id-ID-GadisNeural", labelEn: "Gadis (female)", labelId: "Gadis (cewek)", gender: "female" },
] as const;

export type EdgeVoiceId = (typeof EDGE_ID_VOICES)[number]["id"];

const EDGE_ALIASES: Record<string, EdgeVoiceId> = {
  "id-ID-ArdiNeural": "id-ID-ArdiNeural",
  "id-ID-GadisNeural": "id-ID-GadisNeural",
  ardi: "id-ID-ArdiNeural",
  "edge-ardi": "id-ID-ArdiNeural",
  male: "id-ID-ArdiNeural",
  gadis: "id-ID-GadisNeural",
  "edge-gadis": "id-ID-GadisNeural",
  female: "id-ID-GadisNeural",
};

export function isEdgeVoiceId(id: string | undefined): id is EdgeVoiceId {
  return id === "id-ID-ArdiNeural" || id === "id-ID-GadisNeural";
}

const FEMALE_NAMES =
  /\b(nora|sora|maya|sari|dina|putri|ayu|lara|emma|claire|sarah|elena|hana|rani|nina|lisa|tara|nadia|alya|siti|dewi|intan|wulan|ibu|nenek|kakak perempuan)\b/;

function isIndonesian(lang: string): boolean {
  return lang.toLowerCase().startsWith("id");
}

/** The voice for one beat: the speaker's own voice, else one picked by language and name. */
export function selectVoiceForBeat(
  scene: Pick<SceneDocumentV1, "styleId" | "cast" | "episodeLang" | "narratorVoiceId">,
  beat: Pick<SceneDocumentV1["beats"][number], "speaker">,
  beatIndex = 0,
): VoiceChoice {
  if (!isIndonesian(scene.episodeLang)) {
    const narrator = beat.speaker === "narrator" && scene.narratorVoiceId && !isEdgeVoiceId(scene.narratorVoiceId);
    return { engine: "kokoro", voiceId: narrator ? scene.narratorVoiceId! : selectKokoroVoiceForBeat(scene, beat, beatIndex) };
  }
  if (beat.speaker === "narrator") {
    return { engine: "edge", voiceId: EDGE_ALIASES[scene.narratorVoiceId ?? ""] ?? "id-ID-ArdiNeural" };
  }
  const actorId = beat.speaker.startsWith("actor:") ? beat.speaker.slice("actor:".length) : undefined;
  const actor = scene.cast.find((c) => c.id === actorId) ?? scene.cast[0];
  const explicit = EDGE_ALIASES[actor?.voiceProfileId ?? ""];
  if (explicit) return { engine: "edge", voiceId: explicit };
  const hint = `${actor?.id ?? ""} ${actor?.displayName ?? ""}`.toLowerCase();
  return { engine: "edge", voiceId: FEMALE_NAMES.test(hint) || actor?.voiceProfileId === "bf_emma" || actor?.voiceProfileId === "af_heart" ? "id-ID-GadisNeural" : "id-ID-ArdiNeural" };
}

/** One word as the voice engine spoke it, in seconds from the start of that line's audio. */
export interface EngineWordTiming {
  text: string;
  startSec: number;
  endSec: number;
}

const norm = (w: string) => w.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

/**
 * Voice first: put the script's spoken words on the times the engine reported. Words that match
 * take the engine's times exactly; a run that differs (a number read out as several words, a
 * symbol) shares the engine's time for that run by length. Times are offset by `offsetSec`.
 */
export function alignSpokenToEngineTimings(
  spokenWords: readonly string[],
  timings: readonly EngineWordTiming[],
  offsetSec = 0,
): AlignedSpokenWord[] {
  const out: AlignedSpokenWord[] = [];
  if (spokenWords.length === 0) return out;
  const eng = timings.filter((t) => norm(t.text).length > 0 && t.endSec >= t.startSec);
  if (eng.length === 0) return out;
  const put = (word: string, s: number, e: number) =>
    out.push({ word, startSec: Number((offsetSec + s).toFixed(4)), endSec: Number((offsetSec + Math.max(e, s + 0.02)).toFixed(4)) });
  const share = (words: readonly string[], s: number, e: number) => {
    const lens = words.map((w) => Math.max(1, norm(w).length));
    const total = lens.reduce((a, b) => a + b, 0);
    let acc = 0;
    words.forEach((w, k) => {
      const a = s + ((e - s) * acc) / total;
      acc += lens[k]!;
      put(w, a, s + ((e - s) * acc) / total);
    });
  };
  let i = 0;
  let j = 0;
  while (i < spokenWords.length) {
    if (j >= eng.length) {
      const last = eng[eng.length - 1]!;
      share(spokenWords.slice(i), last.endSec, last.endSec + 0.05 * (spokenWords.length - i));
      break;
    }
    if (norm(spokenWords[i]!) === norm(eng[j]!.text)) {
      put(spokenWords[i]!, eng[j]!.startSec, eng[j]!.endSec);
      i += 1;
      j += 1;
      continue;
    }
    // Find the nearest point where the two agree again.
    let best: [number, number] | null = null;
    for (let span = 1; span <= 12 && !best; span += 1) {
      for (let di = 0; di <= span; di += 1) {
        const dj = span - di;
        const si = i + di;
        const ej = j + dj;
        if (si < spokenWords.length && ej < eng.length && norm(spokenWords[si]!) === norm(eng[ej]!.text) && (di > 0 || dj > 0)) {
          best = [si, ej];
          break;
        }
      }
    }
    const [si, ej] = best ?? [spokenWords.length, eng.length];
    const startSec = eng[j]!.startSec;
    const endSec = ej > j ? eng[ej - 1]!.endSec : eng[Math.min(ej, eng.length - 1)]!.startSec;
    if (si > i) share(spokenWords.slice(i, si), startSec, Math.max(startSec + 0.02 * (si - i), endSec));
    i = si;
    j = ej;
  }
  return out;
}
