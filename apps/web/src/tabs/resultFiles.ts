import { buildPrefilledPromptText } from "@mehan-studio/pipeline/browser";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";

/** Files of step ⑤ Result: subtitles, cover, score, and the prompts for the Owner's AI. */

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

/** Subtitle cues from the word map: at most 7 words or 3.5 s, broken at pauses. */
export function subtitleCues(wordMap: EpisodeWordMap): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  for (const beat of wordMap.beats) {
    let group: (typeof beat.words)[number][] = [];
    const flush = () => {
      if (group.length === 0) return;
      cues.push({ startSec: group[0]!.startSec, endSec: group[group.length - 1]!.endSec, text: group.map((w) => w.display).join(" ") });
      group = [];
    };
    for (const w of beat.words) {
      const prev = group[group.length - 1];
      if (prev && (group.length >= 7 || w.endSec - group[0]!.startSec > 3.5 || w.startSec - prev.endSec > 0.45)) flush();
      group.push(w);
    }
    flush();
  }
  return cues;
}

function stamp(sec: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(r, 3)}`;
}

export function buildSrt(wordMap: EpisodeWordMap): string {
  return subtitleCues(wordMap)
    .map((c, i) => `${i + 1}\n${stamp(c.startSec, ",")} --> ${stamp(c.endSec, ",")}\n${c.text}\n`)
    .join("\n");
}

export function buildVtt(wordMap: EpisodeWordMap): string {
  return `WEBVTT\n\n${subtitleCues(wordMap)
    .map((c) => `${stamp(c.startSec, ".")} --> ${stamp(c.endSec, ".")}\n${c.text}\n`)
    .join("\n")}`;
}

/**
 * A plain 0–100 score from what the film checks found: framing and safe-zone errors weigh most,
 * then warnings, then stand-ins (objects without a real model yet).
 */
export function qualityScore(errors: number, warnings: number, standIns: number): number {
  return Math.max(0, Math.min(100, 100 - errors * 15 - warnings * 4 - standIns * 5));
}

/**
 * The asset prompt: the house prop card (the same one Assets → Prompt kit copies, so its answer
 * imports as is), followed by only the nouns that are still stand-ins.
 */
export function buildAssetPrompt(standIns: readonly string[], styleId: string, lang: "en" | "id"): string {
  const card = buildPrefilledPromptText({ cardId: "prompt_1a_prop" });
  const list = standIns.map((n) => `- ${n}`).join("\n");
  const ask =
    lang === "id"
      ? `Buat satu aset untuk setiap objek di bawah ini (gaya film: ${styleId}). Objek:\n${list}`
      : `Make one asset for each object below (film style: ${styleId}). Objects:\n${list}`;
  return `${card}\n\n${ask}`;
}

export function narrationOf(scene: SceneDocumentV1): string {
  return scene.beats.map((b) => b.rawScript).join("\n");
}

export function downloadText(text: string, fileName: string, mime: string): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
