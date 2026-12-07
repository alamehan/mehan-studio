import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SpikeReceipt } from "./spike-types.ts";
import { runSpikeU01 } from "./spike-u01-phonon-coep.ts";
import { runSpikeU02 } from "./spike-u02-voicebox-licenses.ts";
import { runSpikeU03 } from "./spike-u03-webcodecs-soak.ts";
import { runSpikeU04 } from "./spike-u04-multilang-tts-align.ts";
import { runSpikeU05 } from "./spike-u05-agy-integration.ts";
import { runSpikeU06 } from "./spike-u06-jolt-determinism.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

async function main(): Promise<void> {
  const t0 = performance.now();
  const runners: Array<() => Promise<SpikeReceipt>> = [
    runSpikeU01,
    runSpikeU02,
    runSpikeU03,
    runSpikeU04,
    runSpikeU05,
    runSpikeU06,
  ];

  const receipts: SpikeReceipt[] = [];
  for (const run of runners) {
    const receipt = await run();
    receipts.push(receipt);
    console.log(
      `[spike ${receipt.id}] ${receipt.status} (${receipt.elapsedMs}ms) — ${receipt.title}`,
    );
  }

  const failed = receipts.filter((r) => r.status === "FAIL");
  const report = {
    schemaVersion: 1,
    generatedAtIso: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    totalElapsedMs: Number((performance.now() - t0).toFixed(1)),
    allPassedOrFallback: failed.length === 0,
    spikes: receipts,
  };

  const opsDir = path.join(repoRoot, ".ops");
  mkdirSync(opsDir, { recursive: true });
  const outPath = path.join(opsDir, "spike-report.json");
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  if (failed.length > 0) {
    console.error(`[spike:all] FAIL (${failed.map((f) => f.id).join(", ")})`);
    process.exit(1);
  }
  console.log(`[spike:all] ALL 6 SPIKES VERIFIED (${report.totalElapsedMs}ms) -> .ops/spike-report.json`);
}

main().catch((err) => {
  console.error("[spike:all] Uncaught error:", err);
  process.exit(1);
});
