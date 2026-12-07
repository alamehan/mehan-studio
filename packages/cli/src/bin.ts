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
  runUpgradeCommand,
  startMinimalDevServer,
} from "./commands/episodeCommands.js";
import { startMcpStdioServer } from "./mcp/mcpServer.js";

function readFlag(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const sub = argv[0] ?? "help";
  const workspaceDir = readFlag(argv, "--workspace") ?? process.cwd();

  switch (sub) {
    case "init": {
      const target = argv[1] && !argv[1].startsWith("--") ? argv[1] : process.cwd();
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
      console.log(JSON.stringify(runCatalogCommand(query), null, 2));
      return;
    }
    case "align": {
      const slug = argv[1];
      if (!slug) throw new Error("Usage: mstudio align <slug>");
      console.log(JSON.stringify(runAlignCommand(workspaceDir, slug), null, 2));
      return;
    }
    case "bake": {
      const slug = argv[1];
      if (!slug) throw new Error("Usage: mstudio bake <slug>");
      console.log(JSON.stringify(await runBakeCommand(workspaceDir, slug), null, 2));
      return;
    }
    case "patch-scene": {
      const slug = argv[1];
      const opsRaw = readFlag(argv, "--ops");
      if (!slug || !opsRaw) {
        throw new Error("Usage: mstudio patch-scene <slug> --ops '<json-array>' [--base-sha <sha>] [--unlock]");
      }
      const res = runPatchSceneCommand({
        workspaceDir,
        slug,
        operations: JSON.parse(opsRaw) as ScenePatchOperation[],
        baseSha256: readFlag(argv, "--base-sha"),
        unlock: argv.includes("--unlock"),
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case "lint": {
      const slug = argv[1];
      if (!slug) throw new Error("Usage: mstudio lint <slug>");
      const report = runLintCommand(workspaceDir, slug);
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exit(1);
      return;
    }
    case "contact-sheet": {
      const slug = argv[1];
      if (!slug) throw new Error("Usage: mstudio contact-sheet <slug>");
      console.log(JSON.stringify(await runContactSheetCommand(workspaceDir, slug), null, 2));
      return;
    }
    case "preview-styles": {
      const outDir = readFlag(argv, "--out");
      console.log(JSON.stringify(await runPreviewStylesCommand(outDir), null, 2));
      return;
    }
    case "render": {
      const slug = argv[1];
      if (!slug) throw new Error("Usage: mstudio render <slug>");
      const res = await runRenderCommand(workspaceDir, slug);
      console.log(JSON.stringify(res, null, 2));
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
    default: {
      console.log(
        "Mehan Studio CLI (`mstudio` / `short`)\nCommands: init, dev, doctor, catalog, align, bake, patch-scene, lint, contact-sheet, preview-styles, render, upgrade, mcp",
      );
    }
  }
}

main().catch((err) => {
  console.error(`[mstudio] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
