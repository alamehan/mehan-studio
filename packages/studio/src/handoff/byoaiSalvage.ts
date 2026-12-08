import {
  findCatalogProp,
  formatCompactMotionPromptIndex,
  getAllAvailableCatalogProps,
  matchUniversalCatalogArchetype,
} from "@mehan-studio/assets-core";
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
 * Layer 1: Strips 3+ backtick or tilde Markdown code fences (` ```json ... ``` ` or `~~~json ... ~~~`)
 * and surrounding conversational prose.
 */
export function stripMarkdownAndProse(rawInput: string): {
  extracted: string;
  didStrip: boolean;
} {
  const trimmed = rawInput.trim();
  const fenceMatch = /(?:`{3,}|~{3,})(?:json|jsonc|javascript|ts)?\s*([\s\S]*?)(?:`{3,}|~{3,})/i.exec(
    trimmed,
  );
  const candidate = fenceMatch ? fenceMatch[1]!.trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  if (firstBrace === -1) {
    return { extracted: candidate, didStrip: candidate !== rawInput };
  }

  let depth = 0;
  let inStr = false;
  let esc = false;
  let lastMatchingBrace = -1;

  for (let i = firstBrace; i < candidate.length; i += 1) {
    const ch = candidate[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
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

function stripSingleLineComments(input: string): { stripped: string; didStripComments: boolean } {
  let out = "";
  let inStr = false;
  let esc = false;
  let changed = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const next = input[i + 1] ?? "";
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      changed = true;
      while (i < input.length && input[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    out += ch;
  }

  return { stripped: out, didStripComments: changed };
}

function nextNonWhitespaceIndex(src: string, fromIdx: number): number {
  for (let j = fromIdx; j < src.length; j += 1) {
    if (!/\s/.test(src[j]!)) return j;
  }
  return -1;
}

function looksLikeJsonArrayElementStart(src: string, idx: number): boolean {
  if (idx < 0 || idx >= src.length) return true;
  const ch = src[idx]!;
  if (ch === '"' || ch === "{" || ch === "[" || ch === "]" || ch === "-" || (ch >= "0" && ch <= "9")) {
    return true;
  }
  const tail = src.slice(idx, idx + 6);
  return /^(?:true|false|null)(?:[\s,\]}]|$)/.test(tail);
}

/**
 * Layer 2: Normalizes smart/curly quotes (`“ ” ‘ ’`) and escapes bare inner double-quotes
 * inside string values — including dialogue followed by commas or colons
 * (e.g. `"rawScript": "He shouted "Run!", then ducked"` or `"Label "Warning": acid"`).
 */
export function normalizeSmartQuotesAndInnerQuotes(input: string): {
  normalized: string;
  didNormalize: boolean;
} {
  const commentCleaned = stripSingleLineComments(input);
  const curlyReplaced = commentCleaned.stripped
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  let out = "";
  let inStr = false;
  let inKeyString = false;
  let esc = false;
  let fixedInner = false;
  const containers: ("{" | "[")[] = [];
  let expectingKey = false;

  for (let i = 0; i < curlyReplaced.length; i += 1) {
    const ch = curlyReplaced[i]!;
    if (!inStr) {
      if (ch === "{") {
        containers.push("{");
        expectingKey = true;
      } else if (ch === "[") {
        containers.push("[");
        expectingKey = false;
      } else if (ch === "}" || ch === "]") {
        containers.pop();
        expectingKey = false;
      } else if (ch === ":") {
        expectingKey = false;
      } else if (ch === ",") {
        expectingKey = containers[containers.length - 1] === "{";
      } else if (ch === '"') {
        inStr = true;
        inKeyString = expectingKey;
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
      const nextIdx = nextNonWhitespaceIndex(curlyReplaced, i + 1);
      const nextCh = nextIdx >= 0 ? curlyReplaced[nextIdx]! : "";

      let isClosingQuote = false;
      if (inKeyString) {
        isClosingQuote = nextCh === ":" || nextCh === "";
      } else if (nextCh === "}" || nextCh === "]" || nextCh === "") {
        isClosingQuote = true;
      } else if (nextCh === ",") {
        const afterCommaIdx = nextNonWhitespaceIndex(curlyReplaced, nextIdx + 1);
        const afterCommaCh = afterCommaIdx >= 0 ? curlyReplaced[afterCommaIdx]! : "";
        const topContainer = containers[containers.length - 1];
        if (topContainer === "{") {
          isClosingQuote = afterCommaCh === '"' || afterCommaCh === "}" || afterCommaCh === "";
        } else {
          isClosingQuote = looksLikeJsonArrayElementStart(curlyReplaced, afterCommaIdx);
        }
      }

      if (isClosingQuote) {
        inStr = false;
        inKeyString = false;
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
    didNormalize: commentCleaned.didStripComments || curlyReplaced !== commentCleaned.stripped || fixedInner,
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
  const { stripped } = stripSingleLineComments(input);
  const cleaned = stripped.replace(/,\s*([}\]])/g, "$1");

  const stack: ("{" | "[")[] = [];
  let inStr = false;
  let esc = false;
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
  if (stack.length > 0) {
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

function setAtPath(
  obj: Record<string, unknown>,
  dotPath: string,
  value: unknown,
  baseTemplate?: unknown,
): boolean {
  const parts = normalizeScenePath(dotPath);
  if (parts.length === 0) return false;
  let cur: unknown = obj;
  let baseCur: unknown = baseTemplate;

  for (let i = 0; i < parts.length - 1; i += 1) {
    const p = parts[i]!;
    if (cur === null || typeof cur !== "object") return false;
    if (Array.isArray(cur)) {
      const idx = Number(p);
      if (!Number.isInteger(idx) || idx < 0) return false;
      while (cur.length <= idx) {
        const fallbackElem =
          Array.isArray(baseCur) && baseCur[cur.length] !== undefined
            ? structuredClone(baseCur[cur.length])
            : {};
        cur.push(fallbackElem);
      }
      cur = cur[idx];
      baseCur = Array.isArray(baseCur) ? baseCur[idx] : undefined;
    } else {
      const rec = cur as Record<string, unknown>;
      if (rec[p] === undefined || rec[p] === null || typeof rec[p] !== "object") {
        rec[p] = {};
      }
      cur = rec[p];
      baseCur =
        baseCur && typeof baseCur === "object" && !Array.isArray(baseCur)
          ? (baseCur as Record<string, unknown>)[p]
          : undefined;
    }
  }

  const leaf = parts[parts.length - 1]!;
  if (cur !== null && typeof cur === "object") {
    if (Array.isArray(cur)) {
      const idx = Number(leaf);
      if (!Number.isInteger(idx) || idx < 0) return false;
      while (cur.length <= idx) {
        const fallbackElem =
          Array.isArray(baseCur) && baseCur[cur.length] !== undefined
            ? structuredClone(baseCur[cur.length])
            : null;
        cur.push(fallbackElem);
      }
      cur[idx] = structuredClone(value);
      return true;
    }
    (cur as Record<string, unknown>)[leaf] = structuredClone(value);
    return true;
  }
  return false;
}

/**
 * Layer 5: Restores any subtree locked in `baseScene.userLockedPaths` if the pasted AI JSON
 * attempted to overwrite or drop the creator's manual camera/prop adjustments.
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
      if (setAtPath(cloned, norm, baseVal, baseScene)) {
        restoredPaths.push(norm);
      }
    }
  }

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

function autoHealUnknownCatalogAssets(doc: Record<string, unknown>): boolean {
  const MODIFIER_WORDS = new Set([
    "wooden",
    "wood",
    "brass",
    "glass",
    "stone",
    "iron",
    "steel",
    "gold",
    "golden",
    "silver",
    "ceramic",
    "modern",
    "vintage",
    "cozy",
    "small",
    "large",
    "big",
    "old",
    "new",
  ]);
  let healed = false;
  const isLocalOnly = doc.assetPolicy === "local_only";
  const allLocalProps = getAllAvailableCatalogProps();

  const scoreBestLocalMatch = (rawText: string): (typeof allLocalProps)[number] | undefined => {
    const tokens = rawText
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);
    const headTokens = tokens.filter((t) => !MODIFIER_WORDS.has(t));
    let bestEntry: (typeof allLocalProps)[number] | undefined;
    let bestScore = 0;

    for (const p of allLocalProps) {
      const idParts = p.id.split("-");
      let score = 0;
      for (const tok of headTokens) {
        const singular = tok.endsWith("s") && tok.length > 3 ? tok.slice(0, -1) : tok;
        if (idParts.includes(tok) || idParts.includes(singular)) score += 5;
        else if (p.tags.includes(tok) || p.tags.includes(singular)) score += 4;
      }
      if (score > 0) {
        for (const mod of tokens) {
          if (MODIFIER_WORDS.has(mod) && (idParts.includes(mod) || p.tags.includes(mod))) {
            score += 1;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestEntry = p;
      }
    }
    return bestScore >= 4 ? bestEntry : undefined;
  };

  const healPropList = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const src = (item as { source?: Record<string, unknown> }).source;
      if (!src || typeof src !== "object") continue;

      if (isLocalOnly && (src.type === "sand3d" || src.type === "parametric")) {
        const fallbackCandidate =
          typeof src.fallbackAssetId === "string" && findCatalogProp(src.fallbackAssetId)
            ? src.fallbackAssetId
            : undefined;
        const hintText =
          typeof src.query === "string"
            ? src.query
            : typeof src.modulePath === "string"
              ? src.modulePath.replace(/^(props|custom-props)\//, "").replace(/\.ts$/, "")
              : "stone";
        const matched = fallbackCandidate ?? scoreBestLocalMatch(hintText)?.id ?? matchUniversalCatalogArchetype(hintText).id;
        (item as { source: Record<string, unknown> }).source = {
          type: "catalog",
          assetId: matched,
        };
        healed = true;
        continue;
      }

      if (src.type !== "catalog") continue;
      const rawAssetId = typeof src.assetId === "string" ? src.assetId.trim().toLowerCase() : "";
      if (!rawAssetId || findCatalogProp(rawAssetId)) continue;

      const bestEntry = scoreBestLocalMatch(rawAssetId);

      if (bestEntry) {
        src.assetId = bestEntry.id;
        healed = true;
      } else if (isLocalOnly) {
        const query = rawAssetId.replace(/[-_]+/g, " ").trim() || "stone";
        src.assetId = matchUniversalCatalogArchetype(query).id;
        healed = true;
      } else {
        const query = rawAssetId.replace(/[-_]+/g, " ").trim() || "stone";
        const fallback = matchUniversalCatalogArchetype(query);
        (item as { source: Record<string, unknown> }).source = {
          type: "sand3d",
          query,
          fallbackAssetId: fallback.id,
        };
        healed = true;
      }
    }
  };

  healPropList(doc.props);
  if (Array.isArray(doc.scenes)) {
    for (const s of doc.scenes) {
      if (s && typeof s === "object") {
        healPropList((s as { props?: unknown }).props);
      }
    }
  }
  return healed;
}
export function salvageByoaiResponse(
  rawPaste: string,
  baseScene: SceneDocumentV1,
): ByoaiSalvageReport {
  const appliedLayers: string[] = [];
  const warnings: string[] = [];

  const l1 = stripMarkdownAndProse(rawPaste);
  if (l1.didStrip) appliedLayers.push("L1:strip-fences-and-prose");

  const l2 = normalizeSmartQuotesAndInnerQuotes(l1.extracted);
  if (l2.didNormalize) appliedLayers.push("L2:normalize-quotes");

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

  const droppedBeatIds: string[] = [];
  const mergedCandidate: Record<string, unknown> = {
    ...structuredClone(baseScene),
    ...parsedRaw,
    schemaVersion: 1,
    episodeSlug: baseScene.episodeSlug,
    ...(baseScene.assetPolicy === "local_only" ? { assetPolicy: "local_only" } : {}),
  };
  if (autoHealUnknownCatalogAssets(mergedCandidate)) {
    appliedLayers.push("L3.5:auto-heal-catalog-assets");
  }

  const fullAttempt = SceneDocumentV1Schema.safeParse(mergedCandidate);
  let validatedDoc: SceneDocumentV1 | null = fullAttempt.success ? fullAttempt.data : null;

  if (!validatedDoc && Array.isArray(mergedCandidate.beats)) {
    const validBeats: SceneBeat[] = [];
    const castIds = new Set(
      (Array.isArray(mergedCandidate.cast) ? mergedCandidate.cast : baseScene.cast).map(
        (c: unknown) =>
          c && typeof c === "object" && "id" in c ? String((c as { id: unknown }).id) : "",
      ),
    );

    const rawScenesArr = Array.isArray(mergedCandidate.scenes)
      ? mergedCandidate.scenes
      : baseScene.scenes;
    const validSceneIds = new Set(
      rawScenesArr
        .map((s: unknown) =>
          s && typeof s === "object" && "id" in s ? String((s as { id: unknown }).id) : "",
        )
        .filter((id) => id.length > 0),
    );
    const rawRootProps = Array.isArray(mergedCandidate.props)
      ? mergedCandidate.props
      : baseScene.props;
    const allKnownPropIds = new Set<string>();
    for (const p of rawRootProps) {
      if (p && typeof p === "object" && "id" in p) {
        allKnownPropIds.add(String((p as { id: unknown }).id));
      }
    }
    for (const s of rawScenesArr) {
      if (s && typeof s === "object" && "props" in s && Array.isArray((s as { props: unknown[] }).props)) {
        for (const p of (s as { props: unknown[] }).props) {
          if (p && typeof p === "object" && "id" in p) {
            allKnownPropIds.add(String((p as { id: unknown }).id));
          }
        }
      }
    }

    for (let i = 0; i < mergedCandidate.beats.length; i += 1) {
      const rawBeat = mergedCandidate.beats[i];
      const beatParsed = BeatSchema.safeParse(rawBeat);
      if (beatParsed.success) {
        const b = beatParsed.data;
        const speakerActorOk =
          !b.speaker.startsWith("actor:") || castIds.has(b.speaker.slice("actor:".length));
        const actionsOk = b.actions.every((a) => castIds.has(a.actorId));
        const sceneIdOk =
          !b.sceneId || validSceneIds.size === 0 || validSceneIds.has(b.sceneId);
        const propActionsOk = b.propActions.every((pa) => allKnownPropIds.has(pa.propId));
        if (speakerActorOk && actionsOk && sceneIdOk && propActionsOk) {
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
      const baseBeatIds = new Set(baseScene.beats.map((b) => b.id));
      const isPartialSubsetPatch =
        parsedRaw.schemaVersion === undefined &&
        droppedBeatIds.length === 0 &&
        validBeats.length < baseScene.beats.length &&
        validBeats.every((b) => baseBeatIds.has(b.id));

      const patchedById = new Map(validBeats.map((b) => [b.id, b] as const));
      const rawEffectiveBeats: SceneBeat[] = isPartialSubsetPatch
        ? baseScene.beats.map((orig) => patchedById.get(orig.id) ?? structuredClone(orig))
        : validBeats;

      const salvagedBeatIds = new Set(rawEffectiveBeats.map((b) => b.id));
      const healBeatAnchor = <T extends { kind: string; beatId?: string; wordIndex?: number; offsetSec?: number }>(
        at: T,
        ownBeatId: string,
      ): T =>
        at.kind === "word" && at.beatId && !salvagedBeatIds.has(at.beatId)
          ? ({ kind: "word", beatId: ownBeatId, wordIndex: 0, offsetSec: 0 } as unknown as T)
          : at;

      const effectiveBeats: SceneBeat[] = rawEffectiveBeats.map((b) => ({
        ...b,
        actions: b.actions.map((a) => ({ ...a, at: healBeatAnchor(a.at, b.id) })),
        hudOverlays: b.hudOverlays.map((h) => ({ ...h, at: healBeatAnchor(h.at, b.id) })),
        propActions: b.propActions.map((pa) => ({ ...pa, at: healBeatAnchor(pa.at, b.id) })),
        sfxCues: b.sfxCues.map((sfx) => ({ ...sfx, at: healBeatAnchor(sfx.at, b.id) })),
      }));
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

      const rawMusic =
        mergedCandidate.music && typeof mergedCandidate.music === "object"
          ? (structuredClone(mergedCandidate.music) as Record<string, unknown>)
          : (structuredClone(baseScene.music) as Record<string, unknown>);
      const climaxAt = rawMusic.climaxAt as { kind?: string; beatId?: string } | undefined;
      if (climaxAt?.kind === "word" && climaxAt.beatId && !salvagedBeatIds.has(climaxAt.beatId)) {
        delete rawMusic.climaxAt;
      }

      const partialCandidate: Record<string, unknown> = {
        ...mergedCandidate,
        beats: effectiveBeats,
        cameraTrack: safeCam.length > 0 ? safeCam : structuredClone(baseScene.cameraTrack),
        music: rawMusic,
      };

      const secondAttempt = SceneDocumentV1Schema.safeParse(partialCandidate);
      if (secondAttempt.success) {
        validatedDoc = secondAttempt.data;
        appliedLayers.push("L4:per-beat-partial-salvage");
        warnings.push(
          isPartialSubsetPatch
            ? `Merged partial beat patch (${validBeats.map((b) => b.id).join(", ")}) into ${effectiveBeats.length}-beat episode.`
            : `Salvaged ${validBeats.length} valid beat(s); skipped ${droppedBeatIds.length} malformed beat(s): ${droppedBeatIds.join(", ")}.`,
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
      repairPrompt: buildLineNumberedRepairPrompt(
        JSON.stringify(mergedCandidate, null, 2),
        issueMsgs,
      ),
    };
  }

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

  const policy = scene.assetPolicy ?? "smart_hybrid";
  const allCatalogIds = getAllAvailableCatalogProps()
    .map((p) => `'${p.id}'`)
    .join(", ");
  const assetPolicyLine =
    policy === "local_only"
      ? `- Asset Policy (\`assetPolicy: "local_only"\`): STRICTLY use ONLY Local Asset Bank props \`{ "type": "catalog", "assetId": "<id>" }\` from [${allCatalogIds}]. Do NOT emit \`sand3d\` queries or custom \`parametric\` modules.`
      : policy === "custom_code"
        ? `- Asset Policy (\`assetPolicy: "custom_code"\`): Check Local Asset Bank [${allCatalogIds}] first; you may also use \`{ "type": "sand3d", "query": "<english noun>" }\` or custom \`parametric\` modules.`
        : `- Asset Policy (\`assetPolicy: "smart_hybrid"\` — Recommended): ALWAYS match Local Asset Bank props \`{ "type": "catalog", "assetId": "<id>" }\` first from [${allCatalogIds}]. Only emit \`{ "type": "sand3d", "query": "<english noun>" }\` when a key physical object is missing locally.`;

  return [
    "You are directing a 60fps 3D animated film in Mehan Studio (`SceneDocumentV1`, schemaVersion: 1).",
    `Goal: ${goalLine}`,
    lockedNote,
    "Asset-First Multi-Scene, 64+16 Motion Bank & 3D Stickman Rules:",
    "- Multi-Scene Stories (`scenes[]` + `beats[].sceneId`): For full stories (30-90s across multiple places), define `scenes: [{ \"id\": \"s01\", \"title\": \"Scene 1\", \"transition\": \"cut\" | \"crossfade\" | \"whip_pan\" | \"flash_cut\", \"environment\": { \"builder\": ..., \"lightMood\": ..., \"timeOfDay01\": 0.35 }, \"castPlacements\": [{ \"actorId\": \"lead\", \"placement\": { \"mode\": \"ground\", \"x\": -0.75, \"z\": -0.25, \"yawDeg\": 20 }, \"walkTo\": { \"x\": -0.4, \"z\": -0.15, \"durationSec\": 2.2 } }], \"props\": [...] }]` and link each beat via `\"sceneId\": \"s01\"`.",
    "- Cast (`cast[]`): Default `\"rigStyle\": \"stickman\"` (~3.7 head-heights stylized 3D stickman; optional `\"mannequin\"`), with `\"displayName\"`, `\"accentColor\"` ('#2563eb', '#ea580c', '#16a34a'), and `\"accessory\"` ('none', 'glasses', 'cap', 'tie', 'headband', 'hardhat'). For pure object/nature/product cinema, set `\"cast\": []` (`object_only` mode) and use `\"speaker\": \"narrator\"`. Place an actor on a chair/bench/sofa via `{ \"mode\": \"surface\", \"targetId\": \"<chairPropId>\", \"socket\": \"seat\" }`.",
    "- Subtitle Style (`captionStyle`): `\"auto\"` (`16:9` -> clean cinema lower-third, `9:16`/`1:1` -> Shorts karaoke pill), `\"cinema_clean\"`, `\"karaoke_pill\"`, or `\"none\"`.",
    "- 3-Level Prop Articulation (`beats[].propActions[]`): Level 1 joint `{\"at\": ..., \"propId\": \"<id>\", \"joint\": \"<jointName>\", \"target\": 1.4, \"durationSec\": 1.2}`; Level 2 named sub-part override `{\"at\": ..., \"propId\": \"<id>\", \"part\": \"<subPartName>\", \"rotateDeg\": [0, 45, 0], \"translate\": [0, 0.1, 0], \"scale\": 1.0, \"visible\": true}`; plus Zero-Token Motion Bank (`beats[].actions[].clip`, `props[].idleMotion`, `beats[].propActions[].motion`):",
    formatCompactMotionPromptIndex(),
    "- Environments (`environment.builder`): 'interior_room', 'exterior_road', 'forest_clearing', 'coastal_water', 'open_horizon', 'editorial_cyclorama', 'planet_surface', 'diorama_island', 'exterior_trench', 'whitebox_arena'.",
    assetPolicyLine,
    "- Voice & Sound Design: Human neural voice (`Kokoro-82M`) and frame-accurate `sound_kit` SFX + ambient room tone run AUTOMATICALLY (`music.autoSfx: true`, `music.ambientTone: 'auto'`). Optional manual `beat.sfxCues` (`sfxId`: 'whoosh', 'impact', 'riser', 'shimmer', 'splash', 'tick').",
    "- Keep beat IDs matching /^b\\d{2,3}$/ and speaker as 'narrator' or 'actor:<castId>'. Use [[Display|Spoken]] dual-token syntax when written text differs from pronunciation.",
    "- Reply with the updated `SceneDocumentV1` JSON.",
    "",
    "Current scene.json:",
    "```json",
    JSON.stringify(scene, null, 2),
    "```",
  ].join("\n");
}
