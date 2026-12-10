#!/usr/bin/env node
import type { ScenePatchOperation } from "@mehan-studio/schema";
import {
  runAlignCommand,
  runBakeCommand,
  runCatalogCommand,
  runContactSheetCommand,
  runDoctorCommand,
  runInitCommand,
  runLintCommand,
  runPatchSceneCommand,
  runPreviewStylesCommand,
  runRenderCommand,
  runScoreCommand,
  runUpgradeCommand,
  startMinimalDevServer,
} from "./commands/episodeCommands.js";
import { startMcpStdioServer } from "./mcp/mcpServer.js";

const VALUE_FLAGS = new Set([
  "--workspace",
  "--query",
  "--ops",
  "--base-sha",
  "--out",
  "--fps",
  "--bundle",
  "--port",
]);

function readFlag(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

function extractPositionals(args: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]!;
    if (VALUE_FLAGS.has(token)) {
      i += 1;
      continue;
    }
    if (token.startsWith("--")) {
      continue;
    }
    out.push(token);
  }
  return out;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const positionals = extractPositionals(argv);
  const sub = positionals[0] ?? "help";
  const slugArg = positionals[1];
  const workspaceDir = readFlag(argv, "--workspace") ?? process.cwd();

  switch (sub) {
    case "init": {
      const target = slugArg ?? process.cwd();
      const res = runInitCommand(target);
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case "doctor": {
      const res = await runDoctorCommand();
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(1);
      return;
    }
    case "catalog": {
      const query = readFlag(argv, "--query") ?? "";
      console.log(JSON.stringify(runCatalogCommand(query, workspaceDir), null, 2));
      return;
    }
    case "align": {
      if (!slugArg) throw new Error("Usage: mstudio align <slug>");
      console.log(JSON.stringify(runAlignCommand(workspaceDir, slugArg), null, 2));
      return;
    }
    case "bake": {
      if (!slugArg) throw new Error("Usage: mstudio bake <slug>");
      console.log(JSON.stringify(await runBakeCommand(workspaceDir, slugArg), null, 2));
      return;
    }
    case "patch-scene": {
      const opsRaw = readFlag(argv, "--ops");
      if (!slugArg || !opsRaw) {
        throw new Error(
          "Usage: mstudio patch-scene <slug> --ops '<json-array>' [--base-sha <sha>] [--unlock]",
        );
      }
      const res = runPatchSceneCommand({
        workspaceDir,
        slug: slugArg,
        operations: JSON.parse(opsRaw) as ScenePatchOperation[],
        baseSha256: readFlag(argv, "--base-sha"),
        unlock: argv.includes("--unlock"),
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case "lint": {
      if (!slugArg) throw new Error("Usage: mstudio lint <slug>");
      const report = runLintCommand(workspaceDir, slugArg);
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exit(1);
      return;
    }
    case "contact-sheet": {
      if (!slugArg) throw new Error("Usage: mstudio contact-sheet <slug>");
      console.log(JSON.stringify(await runContactSheetCommand(workspaceDir, slugArg), null, 2));
      return;
    }
    case "preview-styles": {
      const outDir = readFlag(argv, "--out");
      console.log(JSON.stringify(await runPreviewStylesCommand(outDir), null, 2));
      return;
    }
    case "render": {
      if (!slugArg) throw new Error("Usage: mstudio render <slug>");
      const res = await runRenderCommand(workspaceDir, slugArg);
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case "score": {
      if (!slugArg) throw new Error("Usage: mstudio score <slug> [--fps <n>]");
      const fpsFlag = readFlag(argv, "--fps");
      const report = await runScoreCommand(
        workspaceDir,
        slugArg,
        fpsFlag ? Number(fpsFlag) : undefined,
      );
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exit(1);
      return;
    }
    case "upgrade": {
      const bundlePath = readFlag(argv, "--bundle");
      console.log(
        JSON.stringify(await runUpgradeCommand(workspaceDir, { bundlePath }), null, 2),
      );
      return;
    }
    case "dev": {
      const port = Number(readFlag(argv, "--port") ?? "4321");
      const { url } = await startMinimalDevServer({ workspaceDir, port });
      console.log(`[mstudio dev] Listening on ${url}`);
      return;
    }
    case "mcp": {
      startMcpStdioServer(workspaceDir);
      return;
    }
    case "film-qa": {
      const files = positionals.slice(1);
      if (files.length === 0) throw new Error("Usage: mstudio film-qa <file.mp4> [more.mp4 ...] [--json]");
      const { analyzeFilmQualityFiles } = await import("./qa/FilmQualityGate.js");
      const asJson = argv.includes("--json");
      const results = await analyzeFilmQualityFiles(files, {
        onResult: (r) => {
          if (asJson) return;
          const m = r.report.metrics;
          console.log(
            `${r.report.ok ? "PASS" : "FAIL"}  ${r.file}  (${r.source.width}x${r.source.height}@${r.source.fps}, ${r.analyzeSec.toFixed(0)}s)`,
          );
          console.log(
            `      blur=${m.medianBlur.toFixed(3)} crushP95=${m.crushP95Pct.toFixed(1)}% clipP95=${m.clipP95Pct.toFixed(1)}% motion=${m.medianMotion.toFixed(1)}%/s flat=${m.medianFlatFraction.toFixed(2)} shots=${m.shotCount} transitions=${m.transitionCount} medianShot=${m.medianShotSec.toFixed(2)}s glitches=${m.glitches} flatSec=${m.flatSec.toFixed(1)} shake=${(m.jitterRuntimeFraction * 100).toFixed(0)}%`,
          );
          for (const issue of r.report.issues) console.log(`      ${issue.severity.toUpperCase()} ${issue.code}: ${issue.message}`);
        },
      });
      if (asJson) console.log(JSON.stringify(results, null, 2));
      if (results.some((r) => !r.report.ok)) process.exit(1);
      return;
    }
    default: {
      console.log(
        "Mehan Studio CLI (`mstudio` / `short`)\nCommands: init, dev, doctor, catalog, align, bake, patch-scene, lint, score, film-qa, contact-sheet, preview-styles, render, upgrade, mcp",
      );
    }
  }
}

main().catch((err) => {
  console.error(`[mstudio] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
