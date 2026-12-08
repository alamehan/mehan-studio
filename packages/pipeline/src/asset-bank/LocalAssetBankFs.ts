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
}

export function resolveWorkspaceAssetBankDir(workspaceRoot: string): string {
  return path.join(workspaceRoot, "custom-library", "asset-bank");
}

/**
 * Reads `<workspaceRoot>/custom-library/asset-bank/bank-manifest.json` and all pinned `.glb` binaries.
 * Safe when the directory does not exist yet (returns empty manifest).
 */
export function loadWorkspaceAssetBankSync(workspaceRoot: string): LoadedWorkspaceAssetBank {
  const bankRootDir = resolveWorkspaceAssetBankDir(workspaceRoot);
  const manifestPath = path.join(bankRootDir, "bank-manifest.json");
  const glbBytesById = new Map<string, Uint8Array>();

  if (!existsSync(manifestPath)) {
    return {
      bankRootDir,
      manifestPath,
      manifest: { schemaVersion: 1, entries: [] },
      glbBytesById,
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
    glbBytesById.set(
      entry.catalogEntry.id,
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    );
    validEntries.push(entry);
  }

  return {
    bankRootDir,
    manifestPath,
    manifest: { schemaVersion: 1, entries: validEntries },
    glbBytesById,
  };
}

/**
 * Atomically saves a pinned `LocalAssetBankEntry` and its `.glb` binary into
 * `<workspaceRoot>/custom-library/asset-bank/{bank-manifest.json, glb/<id>.glb}`
 * (preserved across `mstudio upgrade`).
 */
export function saveEntryToWorkspaceAssetBankSync(
  workspaceRoot: string,
  entry: LocalAssetBankEntry,
  glbBytes: Uint8Array,
): LocalAssetBankManifest {
  const loaded = loadWorkspaceAssetBankSync(workspaceRoot);
  const glbDir = path.join(loaded.bankRootDir, "glb");
  mkdirSync(glbDir, { recursive: true });

  const id = entry.catalogEntry.id;
  const safeFileName = `glb/${id}.glb`;
  const normalizedEntry: LocalAssetBankEntry = {
    ...entry,
    glbFileName: safeFileName,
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
  const nextManifest: LocalAssetBankManifest = {
    schemaVersion: 1,
    entries: loaded.manifest.entries.filter((e) => e.catalogEntry.id !== assetId),
  };
  if (existsSync(loaded.bankRootDir)) {
    writeFileSync(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
  }
  return nextManifest;
}
