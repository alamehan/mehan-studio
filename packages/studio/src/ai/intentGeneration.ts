import {
  buildExpressIntentPrompt,
  buildStepIntentPrompt,
  INTENT_STEPS,
  type IntentIntakeResult,
  type IntentPromptOptions,
  type IntentStepId,
  intakeFilmIntent,
  mergeIntentParts,
  normalizeSmartQuotesAndInnerQuotes,
  repairTrailingCommasAndTruncation,
  stripMarkdownAndProse,
} from "@mehan-studio/pipeline/browser";
import type { FilmIntentV3 } from "@mehan-studio/schema";
import { type AiConnection, completeWithAi, type FetchLike } from "./aiProviders.js";

export type IntentGenerationMode = "express" | "step";

export type IntentGenerationProgress =
  | { phase: "asking"; step: IntentStepId | "express"; index: number; total: number }
  | { phase: "repairing"; attempt: number }
  | { phase: "done" };

export interface GenerateIntentOptions extends IntentPromptOptions {
  mode: IntentGenerationMode;
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
  onProgress?: (p: IntentGenerationProgress) => void;
  /** Automatic repair rounds when the reply misses meaning or fails validation (default 1). */
  maxRepairs?: number;
}

export interface GenerateIntentResult {
  intake: IntentIntakeResult;
  /** Raw replies in order, so the user can inspect or copy them. */
  replies: string[];
  calls: number;
}

function parseLoose(text: string): unknown {
  const l3 = repairTrailingCommasAndTruncation(normalizeSmartQuotesAndInnerQuotes(stripMarkdownAndProse(text).extracted).normalized);
  try {
    return JSON.parse(l3.repaired);
  } catch {
    return null;
  }
}

/**
 * Ask the user's own model for a Film Intent. Express = one call; Step-by-step = three small
 * calls (better for small free models). Then the same intake as every other path, plus up to
 * `maxRepairs` automatic repair rounds.
 */
export async function generateFilmIntentWithApi(conn: AiConnection, opts: GenerateIntentOptions): Promise<GenerateIntentResult> {
  const replies: string[] = [];
  let calls = 0;
  const ask = async (prompt: string) => {
    calls += 1;
    const text = await completeWithAi(conn, prompt, {
      json: true,
      ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    replies.push(text);
    return text;
  };
  const intakeOpts = {
    lang: opts.lang,
    ...(opts.aspect ? { aspect: opts.aspect } : {}),
    ...(opts.duration ? { duration: opts.duration } : {}),
    idea: opts.idea,
  };

  let intake: IntentIntakeResult;
  if (opts.mode === "express") {
    opts.onProgress?.({ phase: "asking", step: "express", index: 1, total: 1 });
    intake = intakeFilmIntent(await ask(buildExpressIntentPrompt(opts)), intakeOpts);
  } else {
    const parts: unknown[] = [];
    let context: Partial<FilmIntentV3> | undefined;
    for (let i = 0; i < INTENT_STEPS.length; i += 1) {
      const step = INTENT_STEPS[i]!;
      opts.onProgress?.({ phase: "asking", step, index: i + 1, total: INTENT_STEPS.length });
      const parsed = parseLoose(await ask(buildStepIntentPrompt(step, opts, context)));
      if (parsed !== null) parts.push(parsed);
      // Build the "already decided" context from what is valid so far, never from defaults.
      const sofar = intakeFilmIntent(mergeIntentParts(parts), intakeOpts);
      if (sofar.intent) {
        const decidedPlaces = parts.some((p) => p && typeof p === "object" && ("locations" in (p as object) || "world" in (p as object)));
        context = {
          title: sofar.intent.title,
          logline: sofar.intent.logline,
          beats: sofar.intent.beats,
          ...(decidedPlaces ? { locations: sofar.intent.locations } : {}),
        };
      }
    }
    intake = intakeFilmIntent(mergeIntentParts(parts), intakeOpts);
  }

  const maxRepairs = opts.maxRepairs ?? 1;
  for (let attempt = 1; attempt <= maxRepairs && intake.needsRepair && intake.repairPrompt; attempt += 1) {
    opts.onProgress?.({ phase: "repairing", attempt });
    const repaired = intakeFilmIntent(await ask(intake.repairPrompt), intakeOpts);
    // Keep the repair only when it is at least as usable as what we had.
    if (repaired.ok && (!intake.ok || repaired.ambiguities.length <= intake.ambiguities.length)) intake = repaired;
    else if (!intake.ok) intake = repaired;
    else break;
  }
  opts.onProgress?.({ phase: "done" });
  return { intake, replies, calls };
}
