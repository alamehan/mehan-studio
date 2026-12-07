import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  type EpisodeWordMap,
  EpisodeWordMapSchema,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";

const SLUG_REGEX = /^[a-z0-9-]+$/;

export interface UndoHistoryMeta {
  cursor: number;
  count: number;
}

export function assertValidSlug(slug: string): void {
  if (!SLUG_REGEX.test(slug)) {
    throw new Error(`Invalid episode slug '${slug}'. Expected lowercase alphanumeric/hyphens only.`);
  }
}

export function resolveEpisodeDir(workspaceDir: string, slug: string): string {
  assertValidSlug(slug);
  const episodesRoot = path.resolve(workspaceDir, "episodes");
  const target = path.resolve(episodesRoot, slug);
  const rel = path.relative(episodesRoot, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path traversal rejected for episode '${slug}'.`);
  }
  return target;
}

export function loadEpisodeScene(episodeDir: string): SceneDocumentV1 {
  const scenePath = path.join(episodeDir, "scene.json");
  if (!existsSync(scenePath)) {
    throw new Error(`Missing scene.json in ${episodeDir}`);
  }
  return SceneDocumentV1Schema.parse(JSON.parse(readFileSync(scenePath, "utf8")));
}

export function loadEpisodeWordMapIfPresent(episodeDir: string): EpisodeWordMap | undefined {
  const wmPath = path.join(episodeDir, "word-map.json");
  if (!existsSync(wmPath)) return undefined;
  return EpisodeWordMapSchema.parse(JSON.parse(readFileSync(wmPath, "utf8")));
}

/**
 * Atomically writes `scene.json` and records a snapshot into the persisted 20-slot
 * sliding-window `.history/01.json .. 20.json` + `.history/meta.json` undo stack
 * (100% layout-identical to `@mehan-studio/studio`'s Undo/Redo ring).
 */
export function saveEpisodeSceneWithHistory(episodeDir: string, scene: SceneDocumentV1): void {
  const validated = SceneDocumentV1Schema.parse(scene);
  const historyDir = path.join(episodeDir, ".history");
  mkdirSync(historyDir, { recursive: true });

  const metaPath = path.join(historyDir, "meta.json");
  let prev: UndoHistoryMeta = { cursor: 0, count: 0 };
  if (existsSync(metaPath)) {
    try {
      prev = JSON.parse(readFileSync(metaPath, "utf8")) as UndoHistoryMeta;
    } catch {
      prev = { cursor: 0, count: 0 };
    }
  }

  const scenePath = path.join(episodeDir, "scene.json");
  if (prev.count === 0 && existsSync(scenePath)) {
    writeFileSync(path.join(historyDir, "01.json"), readFileSync(scenePath, "utf8"), "utf8");
    prev = { cursor: 1, count: 1 };
  }

  const serialized = `${JSON.stringify(validated, null, 2)}\n`;
  let nextCursor: number;

  if (prev.cursor < 20) {
    nextCursor = prev.cursor + 1;
    const slotName = `${nextCursor.toString().padStart(2, "0")}.json`;
    writeFileSync(path.join(historyDir, slotName), serialized, "utf8");
  } else {
    // Shift slots 02..20 down to 01..19 so Undo always steps backward 1 edit at a time
    for (let s = 2; s <= 20; s += 1) {
      const srcSlot = path.join(historyDir, `${s.toString().padStart(2, "0")}.json`);
      const dstSlot = path.join(historyDir, `${(s - 1).toString().padStart(2, "0")}.json`);
      if (existsSync(srcSlot)) {
        writeFileSync(dstSlot, readFileSync(srcSlot, "utf8"), "utf8");
      }
    }
    nextCursor = 20;
    writeFileSync(path.join(historyDir, "20.json"), serialized, "utf8");
  }

  const metaContent = `${JSON.stringify({ cursor: nextCursor, count: nextCursor }, null, 2)}\n`;
  const writeAtomic = (dst: string, body: string) => {
    const tmp = `${dst}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
    writeFileSync(tmp, body, "utf8");
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        renameSync(tmp, dst);
        return;
      } catch (err) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
          rmSync(tmp, { force: true });
          throw err;
        }
        const until = Date.now() + 15 * (attempt + 1);
        while (Date.now() < until) {
          // Windows NTFS file-lock backoff
        }
      }
    }
    rmSync(tmp, { force: true });
    throw lastErr;
  };
  writeAtomic(metaPath, metaContent);
  writeAtomic(scenePath, serialized);
}

/**
 * Copies `templates/starter-workspace` into `targetDir`, renaming `_gitignore` -> `.gitignore`.
 */
export function scaffoldBuyerWorkspace(templateStarterDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true });
  for (const entry of readdirSync(templateStarterDir, { withFileTypes: true })) {
    const src = path.join(templateStarterDir, entry.name);
    const dstName = entry.name === "_gitignore" ? ".gitignore" : entry.name;
    const dst = path.join(targetDir, dstName);
    cpSync(src, dst, { recursive: true, force: false });
  }
}
