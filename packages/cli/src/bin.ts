#!/usr/bin/env node
import { installNounKit } from "@mehan-studio/pipeline";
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
  startMinimalDevServer,
  startTurboNode,
} from "./commands/episodeCommands.js";
import { startMcpStdioServer } from "./mcp/mcpServer.js";

// Noun Kit models (`kit-*`) are built on demand: render, bake and lint read them like catalog props.
installNounKit();

const VALUE_FLAGS = new Set([
  "--site",
  "--allow-origin",
  "--workspace",
  "--query",
  "--ops",
  "--base-sha",
  "--out",
  "--fps",
  "--bundle",
  "--port",
  "--lang",
  "--aspect",
  "--duration",
  "--step",
  "--slug",
  "--idea",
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
      if (!slugArg) throw new Error("Usage: mstudio render <slug> [--subframes <n>] [--draft]");
      const subframesFlag = readFlag(argv, "--subframes");
      // Ctrl+C stops at the next frame; finished parts are kept and `mstudio render` resumes.
      const cancel = new AbortController();
      process.once("SIGINT", () => {
        console.error("Stopping after the current frame; run the same command again to resume.");
        cancel.abort();
      });
      const res = await runRenderCommand(workspaceDir, slugArg, {
        ...(subframesFlag ? { subframes: Number(subframesFlag) } : {}),
        ...(argv.includes("--draft") ? { quality: "draft" as const } : {}),
        signal: cancel.signal,
      });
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
    case "dev": {
      const port = Number(readFlag(argv, "--port") ?? "4321");
      const { url } = await startMinimalDevServer({ workspaceDir, port });
      console.log(`[mstudio dev] Listening on ${url}`);
      return;
    }
    case "node": {
      // Turbo: the web app on these origins may hand this PC its renders.
      const port = Number(readFlag(argv, "--port") ?? "4321");
      const siteUrl = readFlag(argv, "--site") ?? "https://alamehan.github.io/mehan-studio/";
      const extra = (readFlag(argv, "--allow-origin") ?? "").split(",").filter(Boolean);
      const allowedOrigins = [new URL(siteUrl).origin, ...extra];
      const { url, pairUrl } = await startTurboNode({ workspaceDir, port, allowedOrigins, siteUrl });
      console.log(`[mstudio node] Turbo on ${url} for ${allowedOrigins.join(", ")}`);
      console.log("[mstudio node] Open this link on this PC to pair the web app (keep it private, it holds this session's key):");
      console.log(pairUrl);
      const { edgeVoiceAvailable } = await import("@mehan-studio/studio");
      console.log(
        (await edgeVoiceAvailable())
          ? "[mstudio node] Indonesian voices (Ardi, Gadis): ready."
          : "[mstudio node] Indonesian voices (Ardi, Gadis) need Python with edge-tts: python -m pip install edge-tts (or set MSTUDIO_PYTHON).",
      );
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
    case "intent": {
      const { runIntentApplyCommand, runIntentPromptCommand, readReplySource } = await import("./commands/intentCommands.js");
      const action = positionals[1];
      const lang = readFlag(argv, "--lang") === "id" ? "id" : readFlag(argv, "--lang") === "en" ? "en" : undefined;
      const aspectFlag = readFlag(argv, "--aspect");
      const aspect = aspectFlag === "16:9" || aspectFlag === "9:16" || aspectFlag === "1:1" ? aspectFlag : undefined;
      const durationFlag = readFlag(argv, "--duration");
      const duration =
        durationFlag === "test8s" || durationFlag === "short15s" || durationFlag === "standard" || durationFlag === "full60s"
          ? durationFlag
          : undefined;
      if (action === "prompt") {
        const idea = positionals.slice(2).join(" ").trim();
        if (!idea) throw new Error('Usage: mstudio intent prompt "<idea>" [--lang en|id] [--aspect 16:9|9:16|1:1] [--duration short15s|standard|full60s] [--step story|world|cast_props]');
        const step = readFlag(argv, "--step") as "story" | "world" | "cast_props" | undefined;
        console.log(runIntentPromptCommand({ idea, ...(lang ? { lang } : {}), ...(aspect ? { aspect } : {}), ...(duration ? { duration } : {}), ...(step ? { step } : {}) }));
        return;
      }
      if (action === "apply") {
        const source = positionals[2];
        if (!source) throw new Error("Usage: mstudio intent apply <reply.json|-> [--slug <film>] [--idea <text>] [--lang en|id] [--aspect ...] [--duration ...]");
        const slug = readFlag(argv, "--slug");
        const idea = readFlag(argv, "--idea");
        const res = await runIntentApplyCommand({
          workspaceDir,
          reply: readReplySource(source),
          ...(slug ? { slug } : {}),
          ...(idea ? { idea } : {}),
          ...(lang ? { lang } : {}),
          ...(aspect ? { aspect } : {}),
          ...(duration ? { duration } : {}),
        });
        console.log(JSON.stringify(res, null, 2));
        if (!res.ok) process.exit(1);
        return;
      }
      throw new Error("Usage: mstudio intent <prompt|apply> ...");
    }
    default: {
      console.log(
        "Mehan Studio CLI (`mstudio` / `short`)\nCommands: init, dev, doctor, intent, catalog, align, bake, patch-scene, lint, score, film-qa, contact-sheet, preview-styles, render, node, mcp",
      );
    }
  }
}

main().catch((err) => {
  console.error(`[mstudio] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
