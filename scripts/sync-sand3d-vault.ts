import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ensureSand3dVaultAssetBakedAsync,
  getSand3dPackVaultStatsSync,
  resolveLocalBpyPythonExe,
  resolveWorkspaceSand3dVaultRoot,
  SAND3D_VAULT_DOMAINS,
  searchSand3dPackVaultSync,
  shutdownWarmSand3dCompilerDaemon,
  writeSand3dGlobalIndexFileSync,
} from "@mehan-studio/pipeline";

const CORE_STORY_BAKE_QUERIES: ReadonlyArray<{
  query: string;
  domain?: (typeof SAND3D_VAULT_DOMAINS)[number]["id"];
  articulatedOnly?: boolean;
  take: number;
}> = [
  // Organic vertex-colored trees, moss tufts, ferns, bushes, boulders (`colors="vertex"` spatial gradients!)
  { query: "oak tree", domain: "05-nature-trees-flora", take: 2 },
  { query: "willow tree", domain: "05-nature-trees-flora", take: 2 },
  { query: "pine tree", domain: "05-nature-trees-flora", take: 2 },
  { query: "fern", domain: "05-nature-trees-flora", take: 3 },
  { query: "moss", domain: "05-nature-trees-flora", take: 3 },
  { query: "bush", domain: "05-nature-trees-flora", take: 2 },
  { query: "boulder", domain: "06-nature-rocks-water", take: 3 },
  { query: "mossy rock", domain: "06-nature-rocks-water", take: 2 },
  { query: "driftwood log", domain: "06-nature-rocks-water", take: 2 },
  // Articulated hero machines & everyday story mechanisms
  { query: "frontload washing machine", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "espresso machine", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "task lamp", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "telescope tripod", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "microscope", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "drawer cabinet", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "laptop clamshell", domain: "01-articulated", articulatedOnly: true, take: 2 },
  { query: "wall safe", domain: "01-articulated", articulatedOnly: true, take: 1 },
  { query: "metronome", domain: "01-articulated", articulatedOnly: true, take: 1 },
];

function parseIntArg(argv: readonly string[], flag: string, fallback: number): number {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && argv[idx + 1]) {
    const parsed = Number.parseInt(argv[idx + 1]!, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(repoRoot);
  mkdirSync(path.join(vaultRoot, "packs"), { recursive: true });

  const pyExe = resolveLocalBpyPythonExe(vaultRoot);
  const compilerScript = path.join(repoRoot, "scripts", "sand3d-local-compiler.py");

  const skipMirror = argv.includes("--bake-only");
  const forceFullMirror = argv.includes("--mirror-all") || argv.includes("--full");
  const bakeCore = argv.includes("--bake-core") || argv.includes("--starter") || argv.includes("--full");
  const bakeBatchCount = parseIntArg(argv, "--bake", 0);
  const domainArgIdx = argv.indexOf("--domain");
  const domainFilter =
    domainArgIdx >= 0 && argv[domainArgIdx + 1]
      ? (argv[domainArgIdx + 1] as (typeof SAND3D_VAULT_DOMAINS)[number]["id"])
      : undefined;

  if (!pyExe) {
    console.warn(
      [
        "[sync:sand3d] Optional local Python toolchain not found in custom-library/sand3d-vault/toolchain/.venv.",
        "  To enable 116K Columnar DNA mirroring & offline vertex-color compilation on a fresh clone, run:",
        "    python -m venv custom-library/sand3d-vault/toolchain/.venv",
        "    custom-library/sand3d-vault/toolchain/.venv/Scripts/pip install bpy==5.2.5 sand3d==1.7.0 pyarrow",
        "  (Built-in 75 cleanroom .glb props continue working 100% offline without Python.)",
      ].join("\n"),
    );
  }

  if (!skipMirror && pyExe && existsSync(compilerScript)) {
    const subCmd = forceFullMirror ? "mirror-all" : "delta-mirror";
    console.log(`[sync:sand3d] Running sovereign Columnar Range ${subCmd} (0 PNG bytes)...`);
    execFileSync(pyExe, [compilerScript, subCmd, vaultRoot], { stdio: "inherit" });
  }

  try {
    if (bakeCore && pyExe) {
      const candidateIds: string[] = [];
      const seen = new Set<string>();
      for (const q of CORE_STORY_BAKE_QUERIES) {
        const res = searchSand3dPackVaultSync(repoRoot, {
          query: q.query,
          domain: q.domain ?? "all",
          articulatedOnly: q.articulatedOnly,
          stageRole: "prop",
          limit: q.take * 4,
        });
        let picked = 0;
        for (const item of res.items) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          if (!item.isBaked) {
            candidateIds.push(item.id);
            picked += 1;
            if (picked >= q.take) break;
          }
        }
      }

      if (candidateIds.length > 0) {
        console.log(
          `[sync:sand3d] Pre-baking ${candidateIds.length} spatial-vertex-color Core Story assets offline via warm bpy 5.2.5...`,
        );
        let okCount = 0;
        for (const assetId of candidateIds) {
          const baked = await ensureSand3dVaultAssetBakedAsync(repoRoot, { assetId });
          if (baked) {
            okCount += 1;
            console.log(
              `  [baked ${okCount}/${candidateIds.length}] ${baked.catalogEntry.id} (${baked.catalogEntry.titleEn}) · front=${baked.catalogEntry.frontYawOffsetDeg ?? 0}° · joints=${baked.catalogEntry.nJoints ?? 0}`,
            );
          }
        }
      }
    }

    if (bakeBatchCount > 0 && pyExe) {
      const res = searchSand3dPackVaultSync(repoRoot, {
        domain: domainFilter ?? "all",
        stageRole: "prop",
        limit: Math.min(200, bakeBatchCount * 3),
      });
      const unbaked = res.items.filter((i) => !i.isBaked).slice(0, bakeBatchCount);
      console.log(`[sync:sand3d] Offline batch-baking ${unbaked.length} local DNA assets...`);
      let done = 0;
      for (const it of unbaked) {
        const baked = await ensureSand3dVaultAssetBakedAsync(repoRoot, { assetId: it.id });
        if (baked) done += 1;
      }
      console.log(`[sync:sand3d] Batch-baked ${done}/${unbaked.length} assets into .s3dpack.`);
    }

    const indexPath = writeSand3dGlobalIndexFileSync(repoRoot);
    const stats = getSand3dPackVaultStatsSync(repoRoot);
    console.log(
      `\n[sync:sand3d] Sovereign Local Vault Ready:\n` +
        `  - Total Sovereign Assets : ${stats.totalAssets.toLocaleString()} (DNA: ${(stats.dnaAssets ?? 0).toLocaleString()} · Pre-Baked GLB: ${(stats.bakedAssets ?? 0).toLocaleString()})\n` +
        `  - Warm Local bpy Ready   : ${stats.localCompilerReady ? "YES (100% offline compile)" : "NO"}\n` +
        `  - Pack Shards Index      : ${indexPath}`,
    );
  } finally {
    shutdownWarmSand3dCompilerDaemon();
  }
}

main().catch((err) => {
  shutdownWarmSand3dCompilerDaemon();
  console.error("[sync:sand3d] Fatal error:", err);
  process.exitCode = 1;
});
