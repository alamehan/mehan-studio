import {
  BeatSchema,
  normalizeScenePath,
  type SceneBeat,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import type { StudioLocale } from "../i18n/copy.js";

export interface ByoaiSalvageReport {
  ok: boolean;
  salvagedScene: SceneDocumentV1 | null;
  appliedLayers: string[];
  salvagedBeatCount: number;
  droppedBeatIds: string[];
  protectedLockedPaths: string[];
  warnings: string[];
  repairPrompt: string | null;
}

/**
 * Layer 1: Strips Markdown code fences (` ```json ... ``` `) and surrounding conversational prose
 * ("Sure! Here is your updated scene.json: { ... } Hope this helps!").
 */
export function stripMarkdownAndProse(rawInput: string): {
  extracted: string;
  didStrip: boolean;
} {
  const trimmed = rawInput.trim();
  const fenceMatch = /```(?:json|jsonc|javascript|ts)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1]!.trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  if (firstBrace === -1) {
    return { extracted: candidate, didStrip: candidate !== rawInput };
  }

  // Scan forward tracking string state to find the matching root '}' if complete,
  // or take until end if truncated (Layer 3 closes truncated structures).
  let depth = 0;
  let inStr = false;
  let esc = false;
  let lastMatchingBrace = -1;

  for (let i = firstBrace; i < candidate.length; i += 1) {
    const ch = candidate[i]!;
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === "\\") {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        lastMatchingBrace = i;
        break;
      }
    }
  }

  const sliced =
    lastMatchingBrace !== -1
      ? candidate.slice(firstBrace, lastMatchingBrace + 1)
      : candidate.slice(firstBrace);

  return {
    extracted: sliced,
    didStrip: sliced !== rawInput.trim(),
  };
}

/**
 * Layer 2: Normalizes smart/curly quotes (`“ ” ‘ ’`) and escapes bare inner double-quotes
 * inside string values (e.g. `"rawScript": "He shouted "Eureka!" loudly"`).
 */
export function normalizeSmartQuotesAndInnerQuotes(input: string): {
  normalized: string;
  didNormalize: boolean;
} {
  const curlyReplaced = input
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  let out = "";
  let inStr = false;
  let esc = false;
  let fixedInner = false;

  const nextNonSpaceChar = (src: string, fromIdx: number): string => {
    for (let j = fromIdx; j < src.length; j += 1) {
      const c = src[j]!;
      if (!/\s/.test(c)) return c;
    }
    return "";
  };

  for (let i = 0; i < curlyReplaced.length; i += 1) {
    const ch = curlyReplaced[i]!;
    if (!inStr) {
      if (ch === '"') {
        inStr = true;
      }
      out += ch;
      continue;
    }

    if (esc) {
      esc = false;
      out += ch;
      continue;
    }

    if (ch === "\\") {
      esc = true;
      out += ch;
      continue;
    }

    if (ch === '"') {
      // Valid closing quote in JSON is followed by `:`, `,`, `}`, `]`, or EOF
      const next = nextNonSpaceChar(curlyReplaced, i + 1);
      if (next === ":" || next === "," || next === "}" || next === "]" || next === "") {
        inStr = false;
        out += '"';
      } else {
        out += '\\"';
        fixedInner = true;
      }
      continue;
    }

    if (ch === "\n") {
      out += "\\n";
      fixedInner = true;
      continue;
    }
    if (ch === "\r") {
      continue;
    }

    out += ch;
  }

  return {
    normalized: out,
    didNormalize: curlyReplaced !== input || fixedInner,
  };
}

/**
 * Layer 3: Strips JSONC comments, removes trailing commas before `}` or `]`,
 * and balances truncated trailing quotes/brackets/braces when a web chat hits output limits.
 */
export function repairTrailingCommasAndTruncation(input: string): {
  repaired: string;
  didRepair: boolean;
} {
  // Strip single-line // comments outside strings
  let noComments = "";
  let inStr = false;
  let esc = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const next = input[i + 1] ?? "";
    if (inStr) {
      noComments += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      noComments += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < input.length && input[i] !== "\n") i += 1;
      noComments += "\n";
      continue;
    }
    noComments += ch;
  }

  let cleaned = noComments.replace(/,\s*([}\]])/g, "$1");

  // Track open stack to close truncated JSON safely
  const stack: ("{" | "[")[] = [];
  inStr = false;
  esc = false;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") stack.push("{");
    else if (ch === "[") stack.push("[");
    else if (ch === "}" && stack[stack.length - 1] === "{") stack.pop();
    else if (ch === "]" && stack[stack.length - 1] === "[") stack.pop();
  }

  let closed = cleaned;
  if (inStr) {
    closed += '"';
  }
  // Remove dangling colon or comma before closing truncated containers
  if (stack.length > 0) {
    // If truncated right after `"key":`, inject `null` before closing braces
    if (/:\s*$/.test(closed)) {
      closed += "null";
    } else {
      closed = closed.replace(/,\s*$/, "");
    }
    for (let s = stack.length - 1; s >= 0; s -= 1) {
      closed += stack[s] === "{" ? "}" : "]";
    }
    closed = closed.replace(/,\s*([}\]])/g, "$1");
  }

  return {
    repaired: closed,
    didRepair: closed !== input,
  };
}

function getAtPath(obj: unknown, dotPath: string): unknown {
  const parts = normalizeScenePath(dotPath);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      cur = Number.isInteger(idx) ? cur[idx] : undefined;
    } else {
      cur = (cur as Record<string, unknown>)[part];
    }
  }
  return cur;
}

function setAtPath(obj: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = normalizeScenePath(dotPath);
  if (parts.length === 0) return;
  let cur: unknown = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const p = parts[i]!;
    if (cur === null || typeof cur !== "object") return;
    cur = Array.isArray(cur) ? cur[Number(p)] : (cur as Record<string, unknown>)[p];
  }
  const leaf = parts[parts.length - 1]!;
  if (cur !== null && typeof cur === "object") {
    if (Array.isArray(cur)) {
      const idx = Number(leaf);
      if (Number.isInteger(idx)) cur[idx] = structuredClone(value);
    } else {
      (cur as Record<string, unknown>)[leaf] = structuredClone(value);
    }
  }
}

/**
 * Layer 5: Restores any subtree locked in `baseScene.userLockedPaths` if the pasted AI JSON
 * attempted to overwrite the creator's manual camera/prop adjustments.
 */
export function preserveUserLockedPaths(
  candidate: SceneDocumentV1,
  baseScene: SceneDocumentV1,
): { protectedScene: SceneDocumentV1; restoredPaths: string[] } {
  const locked = baseScene.userLockedPaths ?? [];
  if (locked.length === 0) {
    return { protectedScene: candidate, restoredPaths: [] };
  }

  const cloned = structuredClone(candidate) as unknown as Record<string, unknown>;
  const restoredPaths: string[] = [];

  for (const rawLock of locked) {
    const norm = normalizeScenePath(rawLock).join(".");
    const baseVal = getAtPath(baseScene, norm);
    const candVal = getAtPath(cloned, norm);
    if (baseVal !== undefined && JSON.stringify(baseVal) !== JSON.stringify(candVal)) {
      setAtPath(cloned, norm, baseVal);
      restoredPaths.push(norm);
    }
  }

  // Always preserve existing userLockedPaths union
  const mergedLocks = Array.from(
    new Set([
      ...locked.map((p) => normalizeScenePath(p).join(".")),
      ...(candidate.userLockedPaths ?? []).map((p) => normalizeScenePath(p).join(".")),
    ]),
  );
  cloned.userLockedPaths = mergedLocks;

  return {
    protectedScene: SceneDocumentV1Schema.parse(cloned),
    restoredPaths,
  };
}

/**
 * Layer 6: Generates a compact, line-numbered 1-click repair prompt containing ONLY the offending
 * JSON lines (`±3` context window) and exact error diagnostics so any free web chat fixes it immediately.
 */
export function buildLineNumberedRepairPrompt(
  repairedAttempt: string,
  diagnostics: readonly string[],
): string {
  const lines = repairedAttempt.split("\n");
  // Find line number if JSON.parse reported `position N`
  let focusLine = 1;
  const posMatch = /position\s+(\d+)/i.exec(diagnostics[0] ?? "");
  if (posMatch) {
    const charPos = Number(posMatch[1]);
    focusLine = repairedAttempt.slice(0, charPos).split("\n").length;
  }

  const startLine = Math.max(1, focusLine - 4);
  const endLine = Math.min(lines.length, Math.max(startLine + 14, focusLine + 6));
  const snippet = lines
    .slice(startLine - 1, endLine)
    .map((text, idx) => `${String(startLine + idx).padStart(3, " ")} | ${text}`)
    .join("\n");

  return [
    "Please fix ONLY the JSON / SceneDocumentV1 validation errors below and reply with valid JSON only:",
    "",
    "Errors:",
    ...diagnostics.map((d) => `- ${d}`),
    "",
    `Context (lines ${startLine}-${endLine}):`,
    "```text",
    snippet,
    "```",
  ].join("\n");
}

/**
 * Complete 6-Layer BYOAI JSON Salvage & Repair Engine.
 */
export function salvageByoaiResponse(
  rawPaste: string,
  baseScene: SceneDocumentV1,
): ByoaiSalvageReport {
  const appliedLayers: string[] = [];
  const warnings: string[] = [];

  // Layer 1: Fence & prose strip
  const l1 = stripMarkdownAndProse(rawPaste);
  if (l1.didStrip) appliedLayers.push("L1:strip-fences-and-prose");

  // Layer 2: Smart quotes & unescaped inner quotes
  const l2 = normalizeSmartQuotesAndInnerQuotes(l1.extracted);
  if (l2.didNormalize) appliedLayers.push("L2:normalize-quotes");

  // Layer 3: Comments, trailing commas & truncation closure
  const l3 = repairTrailingCommasAndTruncation(l2.normalized);
  if (l3.didRepair) appliedLayers.push("L3:repair-commas-and-truncation");

  let parsedRaw: Record<string, unknown>;
  try {
    const val = JSON.parse(l3.repaired) as unknown;
    if (val === null || typeof val !== "object" || Array.isArray(val)) {
      throw new Error("Root JSON value must be a SceneDocumentV1 object.");
    }
    parsedRaw = val as Record<string, unknown>;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appliedLayers.push("L6:repair-prompt-generated");
    return {
      ok: false,
      salvagedScene: null,
      appliedLayers,
      salvagedBeatCount: 0,
      droppedBeatIds: [],
      protectedLockedPaths: [],
      warnings: [msg],
      repairPrompt: buildLineNumberedRepairPrompt(l3.repaired, [msg]),
    };
  }

  // Layer 4: Per-beat partial salvage & baseScene fallback hydration
  const droppedBeatIds: string[] = [];
  const mergedCandidate: Record<string, unknown> = {
    ...structuredClone(baseScene),
    ...parsedRaw,
    schemaVersion: 1,
    episodeSlug: baseScene.episodeSlug,
  };

  const fullAttempt = SceneDocumentV1Schema.safeParse(mergedCandidate);
  let validatedDoc: SceneDocumentV1 | null = fullAttempt.success ? fullAttempt.data : null;

  if (!validatedDoc && Array.isArray(mergedCandidate.beats)) {
    const validBeats: SceneBeat[] = [];
    const castIds = new Set(
      (Array.isArray(mergedCandidate.cast) ? mergedCandidate.cast : baseScene.cast).map((c: unknown) =>
        c && typeof c === "object" && "id" in c ? String((c as { id: unknown }).id) : "",
      ),
    );

    for (let i = 0; i < mergedCandidate.beats.length; i += 1) {
      const rawBeat = mergedCandidate.beats[i];
      const beatParsed = BeatSchema.safeParse(rawBeat);
      if (beatParsed.success) {
        const b = beatParsed.data;
        const speakerActorOk =
          !b.speaker.startsWith("actor:") || castIds.has(b.speaker.slice("actor:".length));
        const actionsOk = b.actions.every((a) => castIds.has(a.actorId));
        if (speakerActorOk && actionsOk) {
          validBeats.push(b);
          continue;
        }
      }
      const fallbackId =
        rawBeat && typeof rawBeat === "object" && "id" in rawBeat
          ? String((rawBeat as { id: unknown }).id)
          : `beat_${i + 1}`;
      droppedBeatIds.push(fallbackId);
    }

    if (validBeats.length > 0) {
      const salvagedBeatIds = new Set(validBeats.map((b) => b.id));
      // Filter cameraTrack keyframes referencing dropped beats; fallback to baseScene.cameraTrack if needed
      const rawCam = Array.isArray(mergedCandidate.cameraTrack)
        ? mergedCandidate.cameraTrack
        : baseScene.cameraTrack;
      const safeCam = rawCam.filter((kf: unknown) => {
        if (!kf || typeof kf !== "object") return false;
        const at = (kf as { at?: { kind?: string; beatId?: string } }).at;
        if (at?.kind === "word" && at.beatId && !salvagedBeatIds.has(at.beatId)) {
          return false;
        }
        return true;
      });

      const partialCandidate: Record<string, unknown> = {
        ...mergedCandidate,
        beats: validBeats,
        cameraTrack: safeCam.length > 0 ? safeCam : structuredClone(baseScene.cameraTrack),
      };

      const secondAttempt = SceneDocumentV1Schema.safeParse(partialCandidate);
      if (secondAttempt.success) {
        validatedDoc = secondAttempt.data;
        appliedLayers.push("L4:per-beat-partial-salvage");
        warnings.push(
          `Salvaged ${validBeats.length} valid beat(s); skipped ${droppedBeatIds.length} malformed beat(s): ${droppedBeatIds.join(", ")}.`,
        );
      }
    }
  }

  if (!validatedDoc) {
    const issueMsgs = fullAttempt.success
      ? ["Unknown validation error"]
      : fullAttempt.error.issues.map((iss) => `${iss.path.join(".") || "<root>"}: ${iss.message}`);
    appliedLayers.push("L6:repair-prompt-generated");
    return {
      ok: false,
      salvagedScene: null,
      appliedLayers,
      salvagedBeatCount: 0,
      droppedBeatIds,
      protectedLockedPaths: [],
      warnings: issueMsgs,
      repairPrompt: buildLineNumberedRepairPrompt(JSON.stringify(mergedCandidate, null, 2), issueMsgs),
    };
  }

  // Layer 5: Enforce `userLockedPaths` protection
  const l5 = preserveUserLockedPaths(validatedDoc, baseScene);
  if (l5.restoredPaths.length > 0) {
    appliedLayers.push("L5:preserve-user-locked-paths");
    warnings.push(`Protected locked path(s): ${l5.restoredPaths.join(", ")}.`);
  }

  return {
    ok: true,
    salvagedScene: l5.protectedScene,
    appliedLayers,
    salvagedBeatCount: l5.protectedScene.beats.length,
    droppedBeatIds,
    protectedLockedPaths: l5.restoredPaths,
    warnings,
    repairPrompt: null,
  };
}

/**
 * Builds a concise, self-contained 1-Click BYOAI Prompt for Claude, ChatGPT, or Gemini Web.
 */
export function buildByoaiEpisodePrompt(
  scene: SceneDocumentV1,
  userGoal: string,
  locale: StudioLocale,
): string {
  const goalLine =
    userGoal.trim() ||
    (locale === "id"
      ? "Pertajam pembuka 2 detik pertama dan tambahkan gerak kamera dinamis."
      : "Sharpen the 2-second opening hook and refine dynamic camera framing.");

  const lockedNote =
    scene.userLockedPaths.length > 0
      ? `IMPORTANT: Do NOT modify these locked paths: ${scene.userLockedPaths.join(", ")}.`
      : "All scene paths are unlocked and open for creative refinement.";

  return [
    "You are directing a procedural 3D Short in Mehan Studio (`SceneDocumentV1`, schemaVersion: 1).",
    `Goal: ${goalLine}`,
    lockedNote,
    "Rules:",
    "- Keep beat IDs matching /^b\\d{2,3}$/ (e.g. b01, b02) and speaker as 'narrator' or 'actor:<castId>'.",
    "- Use [[Display|Spoken]] dual-token syntax whenever visual math/dates differ from spoken words.",
    "- If storyGenre is 'factual', include >= 2 verified entries in `sources`.",
    "- Reply with the updated `SceneDocumentV1` JSON.",
    "",
    "Current scene.json:",
    "```json",
    JSON.stringify(scene, null, 2),
    "```",
  ].join("\n");
}
