import { createHash } from "node:crypto";
import { type SceneDocumentV1, SceneDocumentV1Schema } from "./scene.schema.js";

export class SceneConflictError extends Error {
  readonly expectedSha256: string;
  readonly actualSha256: string;

  constructor(expectedSha256: string, actualSha256: string) {
    super(
      `Scene optimistic concurrency conflict (HTTP 409): expected baseSha256=${expectedSha256.slice(0, 12)}, actual=${actualSha256.slice(0, 12)}`,
    );
    this.name = "SceneConflictError";
    this.expectedSha256 = expectedSha256;
    this.actualSha256 = actualSha256;
  }
}

export class LockedPathError extends Error {
  readonly lockedPath: string;

  constructor(lockedPath: string) {
    super(
      `Refusing to overwrite user-locked path '${lockedPath}'. Pass unlock=true only when explicitly requested by the user.`,
    );
    this.name = "LockedPathError";
    this.lockedPath = lockedPath;
  }
}

export interface ScenePatchOperation {
  /**
   * Dot/bracket path relative to SceneDocumentV1 root, e.g. `"cameraTrack[0].framing"` or `"props.1.placement"`.
   */
  path: string;
  value: unknown;
  /**
   * If true (e.g. from interactive Studio mouse gizmo drag), adds `path` into `userLockedPaths`.
   */
  lockPath?: boolean;
}

export interface PatchSceneOptions {
  baseSha256?: string;
  unlock?: boolean;
}

export interface PatchSceneResult {
  document: SceneDocumentV1;
  previousSha256: string;
  nextSha256: string;
}

function canonicalJsonString(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonString(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort((a, b) => a.localeCompare(b));
  return `{${sortedKeys.map((k) => `${JSON.stringify(k)}:${canonicalJsonString(obj[k])}`).join(",")}}`;
}

export function computeSceneSha256(doc: SceneDocumentV1): string {
  return createHash("sha256").update(canonicalJsonString(doc), "utf8").digest("hex");
}

export function normalizeScenePath(rawPath: string): string[] {
  return rawPath
    .trim()
    .replace(/^\/+/, "")
    .replace(/\[(\d+)\]/g, ".$1")
    .split(/[.\/]+/)
    .filter((seg) => seg.length > 0);
}

function pathsOverlapLock(targetSegments: string[], lockedPath: string): boolean {
  const lockedSegments = normalizeScenePath(lockedPath);
  if (lockedSegments.length === 0) return false;
  const minLen = Math.min(targetSegments.length, lockedSegments.length);
  for (let i = 0; i < minLen; i += 1) {
    if (targetSegments[i] !== lockedSegments[i]) {
      return false;
    }
  }
  return true;
}

const FORBIDDEN_PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function setDeepImmutable(root: Record<string, unknown>, segments: string[], value: unknown): void {
  if (segments.length === 0) {
    throw new Error("Patch path cannot be empty.");
  }
  let cursor: unknown = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const key = segments[i]!;
    if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) {
      throw new Error(`Forbidden patch key '${key}'.`);
    }
    if (Array.isArray(cursor)) {
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        throw new RangeError(`Array index '${key}' out of bounds in patch path.`);
      }
      cursor = cursor[idx];
    } else if (cursor && typeof cursor === "object") {
      const rec = cursor as Record<string, unknown>;
      if (!(key in rec) || rec[key] === null || typeof rec[key] !== "object") {
        rec[key] = {};
      }
      cursor = rec[key];
    } else {
      throw new Error(`Cannot traverse non-object segment '${key}'.`);
    }
  }

  const leaf = segments[segments.length - 1]!;
  if (FORBIDDEN_PROTOTYPE_KEYS.has(leaf)) {
    throw new Error(`Forbidden patch key '${leaf}'.`);
  }
  if (Array.isArray(cursor)) {
    const idx = Number(leaf);
    if (!Number.isInteger(idx) || idx < 0 || idx > cursor.length) {
      throw new RangeError(`Leaf array index '${leaf}' out of bounds.`);
    }
    cursor[idx] = value;
  } else if (cursor && typeof cursor === "object") {
    (cursor as Record<string, unknown>)[leaf] = value;
  } else {
    throw new Error(`Cannot assign property '${leaf}' on primitive value.`);
  }
}

/**
 * Applies atomic, schema-verified patches to a `SceneDocumentV1`:
 * 1. Verifies `baseSha256` optimistic concurrency (`SceneConflictError` on stale read).
 * 2. Protects `userLockedPaths` against accidental AI/CLI overwrites (`LockedPathError` unless `unlock: true`).
 * 3. Re-validates the resulting document against `SceneDocumentV1Schema`.
 */
export function patchSceneDocument(
  currentDoc: SceneDocumentV1,
  operations: readonly ScenePatchOperation[],
  options: PatchSceneOptions = {},
): PatchSceneResult {
  const validatedCurrent = SceneDocumentV1Schema.parse(currentDoc);
  const previousSha256 = computeSceneSha256(validatedCurrent);

  if (options.baseSha256 && options.baseSha256 !== previousSha256) {
    throw new SceneConflictError(options.baseSha256, previousSha256);
  }

  const draft = structuredClone(validatedCurrent) as unknown as Record<string, unknown>;
  const lockedSet = new Set(validatedCurrent.userLockedPaths);

  for (const op of operations) {
    const segments = normalizeScenePath(op.path);
    const canonicalDotPath = segments.join(".");

    if (!options.unlock && !op.lockPath) {
      for (const existingLock of lockedSet) {
        if (pathsOverlapLock(segments, existingLock)) {
          throw new LockedPathError(existingLock);
        }
      }
    }

    setDeepImmutable(draft, segments, op.value);

    if (op.lockPath) {
      lockedSet.add(canonicalDotPath);
    } else if (options.unlock) {
      for (const existingLock of [...lockedSet]) {
        if (pathsOverlapLock(segments, existingLock)) {
          lockedSet.delete(existingLock);
        }
      }
    }
  }

  draft.userLockedPaths = [...lockedSet].sort((a, b) => a.localeCompare(b));
  const nextDoc = SceneDocumentV1Schema.parse(draft);
  const nextSha256 = computeSceneSha256(nextDoc);

  return {
    document: nextDoc,
    previousSha256,
    nextSha256,
  };
}
