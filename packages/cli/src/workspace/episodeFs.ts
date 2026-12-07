import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
 * `.history/01.json .. 20.json` + `.history/meta.json` undo ring buffer.
 */
export function saveEpisodeSceneWithHistory(episodeDir: string, scene: SceneDocumentV1): void {
  const validated = SceneDocumentV1Schema.parse(scene);
  const historyDir = path.join(episodeDir, ".history");
  mkdirSync(historyDir, { recursive: true });

  const metaPath = path.join(historyDir, "meta.json");
  let meta: UndoHistoryMeta = { cursor: 0, count: 0 };
  if (existsSync(metaPath)) {
    try {
      meta = JSON.parse(readFileSync(metaPath, "utf8")) as UndoHistoryMeta;
    } catch {
      meta = { cursor: 0, count: 0 };
    }
  }

  const nextCursor = (meta.cursor % 20) + 1;
  const slotName = `${nextCursor.toString().padStart(2, "0")}.json`;
  const serialized = `${JSON.stringify(validated, null, 2)}\n`;

  writeFileSync(path.join(historyDir, slotName), serialized, "utf8");
  writeFileSync(
    metaPath,
    `${JSON.stringify({ cursor: nextCursor, count: Math.min(20, meta.count + 1) }, null, 2)}\n`,
    "utf8",
  );

  const tmpScene = path.join(episodeDir, "scene.json.tmp");
  writeFileSync(tmpScene, serialized, "utf8");
  renameSync(tmpScene, path.join(episodeDir, "scene.json"));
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
