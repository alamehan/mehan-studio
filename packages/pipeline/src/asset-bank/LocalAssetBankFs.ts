import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  type LocalAssetBankEntry,
  type LocalAssetBankManifest,
  LocalAssetBankManifestSchema,
} from "./LocalAssetBank.js";

export interface LoadedWorkspaceAssetBank {
  bankRootDir: string;
  manifestPath: string;
  manifest: LocalAssetBankManifest;
  glbBytesById: Map<string, Uint8Array>;
  authoringSpecsById: Map<string, Record<string, unknown>>;
}

export function resolveWorkspaceAssetBankDir(workspaceRoot: string): string {
  return path.join(workspaceRoot, "custom-library", "asset-bank");
}

/**
 * Reads `<workspaceRoot>/custom-library/asset-bank/bank-manifest.json`, pinned `.glb` binaries,
 * and optional `specs/<id>.authoring.json` source files.
 * Safe when the directory does not exist yet (returns empty manifest).
 */
export function loadWorkspaceAssetBankSync(workspaceRoot: string): LoadedWorkspaceAssetBank {
  const bankRootDir = resolveWorkspaceAssetBankDir(workspaceRoot);
  const manifestPath = path.join(bankRootDir, "bank-manifest.json");
  const glbBytesById = new Map<string, Uint8Array>();
  const authoringSpecsById = new Map<string, Record<string, unknown>>();

  if (!existsSync(manifestPath)) {
    return {
      bankRootDir,
      manifestPath,
      manifest: { schemaVersion: 1, entries: [] },
      glbBytesById,
      authoringSpecsById,
    };
  }

  let parsedManifest: LocalAssetBankManifest = { schemaVersion: 1, entries: [] };
  try {
    const rawJson = JSON.parse(readFileSync(manifestPath, "utf8")) as unknown;
    const validated = LocalAssetBankManifestSchema.parse(rawJson);
    parsedManifest = {
      schemaVersion: 1,
      entries: validated.entries as LocalAssetBankEntry[],
    };
  } catch {
    parsedManifest = { schemaVersion: 1, entries: [] };
  }

  const validEntries: LocalAssetBankEntry[] = [];
  for (const entry of parsedManifest.entries) {
    const rel = entry.glbFileName.replace(/^\/+/, "");
    if (rel.includes("..")) continue;
    const glbAbs = path.join(bankRootDir, rel);
    if (!existsSync(glbAbs)) continue;
    const buf = readFileSync(glbAbs);
    const id = entry.catalogEntry.id;
    glbBytesById.set(
      id,
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    );
    const specRel = entry.authoringFileName ?? `specs/${id}.authoring.json`;
    if (!specRel.includes("..")) {
      const specAbs = path.join(bankRootDir, specRel);
      if (existsSync(specAbs)) {
        try {
          const parsedSpec = JSON.parse(readFileSync(specAbs, "utf8")) as Record<string, unknown>;
          authoringSpecsById.set(id, parsedSpec);
        } catch {
          // Ignore malformed authoring JSON
        }
      }
    }
    validEntries.push(entry);
  }

  return {
    bankRootDir,
    manifestPath,
    manifest: { schemaVersion: 1, entries: validEntries },
    glbBytesById,
    authoringSpecsById,
  };
}

/**
 * Atomically saves a pinned `LocalAssetBankEntry`, its `.glb` binary, and optional `specs/<id>.authoring.json`
 * into `<workspaceRoot>/custom-library/asset-bank/` (the Owner's library, never overwritten).
 */
export function saveEntryToWorkspaceAssetBankSync(
  workspaceRoot: string,
  entry: LocalAssetBankEntry,
  glbBytes: Uint8Array,
  authoringSpec?: Record<string, unknown>,
): LocalAssetBankManifest {
  const loaded = loadWorkspaceAssetBankSync(workspaceRoot);
  const glbDir = path.join(loaded.bankRootDir, "glb");
  mkdirSync(glbDir, { recursive: true });

  const id = entry.catalogEntry.id;
  const safeFileName = `glb/${id}.glb`;
  let authoringFileName = entry.authoringFileName;
  if (authoringSpec && typeof authoringSpec === "object") {
    const specsDir = path.join(loaded.bankRootDir, "specs");
    mkdirSync(specsDir, { recursive: true });
    authoringFileName = `specs/${id}.authoring.json`;
    writeFileSync(
      path.join(loaded.bankRootDir, authoringFileName),
      `${JSON.stringify(authoringSpec, null, 2)}\n`,
      "utf8",
    );
  }
  const normalizedEntry: LocalAssetBankEntry = {
    ...entry,
    glbFileName: safeFileName,
    ...(authoringFileName ? { authoringFileName } : {}),
    byteLength: glbBytes.byteLength,
  };

  const outGlbPath = path.join(loaded.bankRootDir, safeFileName);
  writeFileSync(outGlbPath, glbBytes);

  const nextEntries = loaded.manifest.entries.filter((e) => e.catalogEntry.id !== id);
  nextEntries.unshift(normalizedEntry);

  const nextManifest: LocalAssetBankManifest = {
    schemaVersion: 1,
    entries: nextEntries,
  };
  writeFileSync(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
  return nextManifest;
}

export function removeEntryFromWorkspaceAssetBankSync(
  workspaceRoot: string,
  assetId: string,
): LocalAssetBankManifest {
  const loaded = loadWorkspaceAssetBankSync(workspaceRoot);
  if (!/^[a-z0-9-]+$/.test(assetId)) {
    return loaded.manifest;
  }
  const glbPath = path.join(loaded.bankRootDir, "glb", `${assetId}.glb`);
  if (existsSync(glbPath)) {
    rmSync(glbPath, { force: true });
  }
  const specPath = path.join(loaded.bankRootDir, "specs", `${assetId}.authoring.json`);
  if (existsSync(specPath)) {
    rmSync(specPath, { force: true });
  }
  const nextManifest: LocalAssetBankManifest = {
    schemaVersion: 1,
    entries: loaded.manifest.entries.filter((e) => e.catalogEntry.id !== assetId),
  };
  if (existsSync(loaded.bankRootDir)) {
    writeFileSync(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
  }
  return nextManifest;
}
