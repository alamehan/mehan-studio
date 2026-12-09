import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type MotionLibraryV1, MotionLibraryV1Schema } from "@mehan-studio/schema";
import {
  type MotionBankManifest,
  MotionBankManifestSchema,
  sanitizeMotionLibraryId,
} from "./MotionBank.js";

export interface LoadedWorkspaceMotionBank {
  bankRootDir: string;
  manifestPath: string;
  manifest: MotionBankManifest;
  libraries: MotionLibraryV1[];
}

export function resolveWorkspaceMotionBankDir(workspaceRoot: string): string {
  return path.join(workspaceRoot, "custom-library", "motion-bank");
}

export function loadWorkspaceMotionBankSync(workspaceRoot: string): LoadedWorkspaceMotionBank {
  const bankRootDir = resolveWorkspaceMotionBankDir(workspaceRoot);
  const manifestPath = path.join(bankRootDir, "motion-manifest.json");
  if (!existsSync(manifestPath)) {
    return {
      bankRootDir,
      manifestPath,
      manifest: { schemaVersion: 1, libraries: [] },
      libraries: [],
    };
  }

  let parsedManifest: MotionBankManifest = { schemaVersion: 1, libraries: [] };
  try {
    parsedManifest = MotionBankManifestSchema.parse(
      JSON.parse(readFileSync(manifestPath, "utf8")),
    );
  } catch {
    parsedManifest = { schemaVersion: 1, libraries: [] };
  }

  const validMeta: MotionBankManifest["libraries"] = [];
  const libraries: MotionLibraryV1[] = [];

  for (const item of parsedManifest.libraries) {
    const rel = item.fileName.replace(/^\/+/, "");
    if (rel.includes("..")) continue;
    const abs = path.join(bankRootDir, rel);
    if (!existsSync(abs)) continue;
    try {
      const lib = MotionLibraryV1Schema.parse(JSON.parse(readFileSync(abs, "utf8")));
      libraries.push(lib);
      validMeta.push(item);
    } catch {
      // Skip corrupted file
    }
  }

  return {
    bankRootDir,
    manifestPath,
    manifest: { schemaVersion: 1, libraries: validMeta },
    libraries,
  };
}

export function saveLibraryToWorkspaceMotionBankSync(
  workspaceRoot: string,
  rawLib: MotionLibraryV1,
): LoadedWorkspaceMotionBank {
  const lib = MotionLibraryV1Schema.parse({
    ...rawLib,
    id: sanitizeMotionLibraryId(rawLib.id),
  });
  const loaded = loadWorkspaceMotionBankSync(workspaceRoot);
  const libDir = path.join(loaded.bankRootDir, "libraries");
  mkdirSync(libDir, { recursive: true });

  const fileName = `libraries/${lib.id}.json`;
  writeFileSync(path.join(loaded.bankRootDir, fileName), `${JSON.stringify(lib, null, 2)}\n`, "utf8");

  const nextLibraries = loaded.manifest.libraries.filter((x) => x.id !== lib.id);
  nextLibraries.unshift({
    id: lib.id,
    titleEn: lib.titleEn,
    titleId: lib.titleId,
    fileName,
    clipCount: lib.clips.length,
    savedAtIso: new Date().toISOString(),
  });

  const nextManifest: MotionBankManifest = {
    schemaVersion: 1,
    libraries: nextLibraries,
  };
  writeFileSync(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");

  return loadWorkspaceMotionBankSync(workspaceRoot);
}

export function removeLibraryFromWorkspaceMotionBankSync(
  workspaceRoot: string,
  libraryId: string,
): LoadedWorkspaceMotionBank {
  const cleanId = sanitizeMotionLibraryId(libraryId);
  const loaded = loadWorkspaceMotionBankSync(workspaceRoot);
  const abs = path.join(loaded.bankRootDir, "libraries", `${cleanId}.json`);
  if (existsSync(abs)) {
    rmSync(abs, { force: true });
  }
  const nextManifest: MotionBankManifest = {
    schemaVersion: 1,
    libraries: loaded.manifest.libraries.filter((x) => x.id !== cleanId),
  };
  if (existsSync(loaded.bankRootDir)) {
    writeFileSync(loaded.manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
  }
  return loadWorkspaceMotionBankSync(workspaceRoot);
}
