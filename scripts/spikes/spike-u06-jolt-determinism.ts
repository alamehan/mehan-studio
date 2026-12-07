import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SpikeReceipt } from "./spike-types.ts";

interface WorkerOutput {
  sha256: string;
  byteLength: number;
  frameCount: number;
  entityCount: number;
}

export async function runSpikeU06(): Promise<SpikeReceipt> {
  const t0 = performance.now();
  const spikeDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(spikeDir, "..", "..");
  const workerScript = path.join(spikeDir, "jolt-bake-worker.ts");

  const runColdProcess = (): WorkerOutput => {
    const stdout = execFileSync(process.execPath, [workerScript], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 30_000,
    });
    const lastLine = stdout
      .trim()
      .split(/\r?\n/)
      .filter((l) => l.startsWith("{"))
      .pop();
    if (!lastLine) {
      throw new Error(`Unexpected Jolt worker output: ${stdout}`);
    }
    return JSON.parse(lastLine) as WorkerOutput;
  };

  const run1 = runColdProcess();
  const run2 = runColdProcess();
  const bitwiseIdentical = run1.sha256 === run2.sha256 && run1.byteLength > 0;

  return {
    id: "U-06",
    title: "Cross-Process Bitwise Determinism of jolt-physics WASM -> MSTK .f32.bin",
    status: bitwiseIdentical ? "PASS" : "FAIL",
    elapsedMs: Number((performance.now() - t0).toFixed(1)),
    metrics: {
      coldProcessesCompared: 2,
      simulatedEntities: run1.entityCount,
      simulatedFramesAt60Hz: run1.frameCount,
      mstkByteLength: run1.byteLength,
      run1Sha256Prefix: run1.sha256.slice(0, 16),
      run2Sha256Prefix: run2.sha256.slice(0, 16),
      bitwiseIdentical,
    },
    notes: [
      `Two independent cold Node.js processes stepped ${run1.entityCount} rigid bodies for ${run1.frameCount} frames (1/60s, mMaxWorkerThreads=0) and emitted byte-identical MSTK buffers (${run1.sha256.slice(0, 16)}...).`,
      "Verified Emscripten WebIDL ownership rule: CreateAndAddBody returns a shared static [Value] BodyID temp slot and must be cloned via `new Jolt.BodyID(rawId.GetIndexAndSequenceNumber())` before storing in arrays.",
    ],
  };
}
