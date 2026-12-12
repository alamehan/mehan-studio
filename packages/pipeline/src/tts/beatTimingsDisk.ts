import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import type { EngineWordTiming } from "./voiceCast.js";

/**
 * Per-word voice times stored next to each line's voice (`audio/<beat>.words.json`, written with
 * Ardi's and Gadis's voices), used only while they match the line's script.
 */
export function readBeatTimingsFromDir(epDir: string, scene: SceneDocumentV1): Map<string, EngineWordTiming[]> {
  const out = new Map<string, EngineWordTiming[]>();
  for (const b of scene.beats) {
    if (b.recordedAudioPath) continue;
    const p = path.join(epDir, "audio", `${b.id}.words.json`);
    if (!existsSync(p)) continue;
    try {
      const r = JSON.parse(readFileSync(p, "utf8")) as { rawScript?: string; words?: EngineWordTiming[] };
      if (r.rawScript === b.rawScript && Array.isArray(r.words)) out.set(b.id, r.words);
    } catch {
      // A damaged timing file: the waveform is read instead.
    }
  }
  return out;
}

/** Keeps only well-formed word times (from an upload or a project file). */
export function cleanEngineTimings(raw: unknown): EngineWordTiming[] {
  return (Array.isArray(raw) ? raw : [])
    .slice(0, 2000)
    .filter(
      (w): w is EngineWordTiming =>
        !!w && typeof w === "object" && typeof (w as EngineWordTiming).text === "string" && Number.isFinite((w as EngineWordTiming).startSec) && Number.isFinite((w as EngineWordTiming).endSec),
    )
    .map((w) => ({ text: w.text.slice(0, 80), startSec: w.startSec, endSec: w.endSec }));
}
