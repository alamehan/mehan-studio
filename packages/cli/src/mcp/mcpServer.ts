import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { buildHeroAssetWithScultaSync, sanitizeLocalBankAssetId } from "@mehan-studio/pipeline";
import {
  type ScenePatchOperation,
  StoryBriefV1Schema,
  WorldKitV1Schema,
} from "@mehan-studio/schema";
import {
  runAlignCommand,
  runBakeCommand,
  runCatalogCommand,
  runContactSheetCommand,
  runLintCommand,
  runListEpisodesCommand,
  runPatchSceneCommand,
  runPollStudioJobsCommand,
  runReadWordDigestCommand,
  runRenderCommand,
  runScoreCommand,
} from "../commands/episodeCommands.js";
import { runIntentApplyCommand, runIntentPromptCommand } from "../commands/intentCommands.js";
import { resolveEpisodeDir } from "../workspace/episodeFs.js";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export const MCP_TOOLS_MANIFEST = [
  {
    name: "list_episodes",
    description: "List all episodes in the workspace along with active-context and selection note presence.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "read_word_digest",
    description: "Read the compact <400-token word-digest.txt word-index timing table for an episode.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
      },
    },
  },
  {
    name: "catalog_search",
    description: "Search built-in procedural and CC0 props, character costumes, acoustic stems, and Foley SFX.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keyword or tag (e.g. 'lab', 'car', 'glass')." },
      },
    },
  },
  {
    name: "query_catalog",
    description: "Alias of catalog_search for querying rigs, props, semantic sockets, stems, and Foley SFX.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keyword or tag (e.g. 'lab', 'car', 'glass')." },
      },
    },
  },
  {
    name: "lint_episode",
    description: "Run all three <50ms zero-token gates (MathSafeZoneLinter, AstGate, RetentionGate) on an episode.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
      },
    },
  },
  {
    name: "patch_scene",
    description: "Atomically patch episodes/<slug>/scene.json with baseSha256 optimistic concurrency and userLockedPaths protection.",
    inputSchema: {
      type: "object",
      required: ["slug", "operations"],
      properties: {
        slug: { type: "string" },
        operations: {
          type: "array",
          items: {
            type: "object",
            required: ["path", "value"],
            properties: {
              path: { type: "string" },
              value: {},
              lockPath: { type: "boolean" },
            },
          },
        },
        baseSha256: { type: "string" },
        unlock: { type: "boolean" },
      },
    },
  },
  {
    name: "align_episode",
    description: "Synthesize $0 local voiceovers, run bilingual forced alignment, and emit word-map.json + word-digest.txt + -14 LUFS mix.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "bake_physics",
    description: "Bake deterministic 60fps Jolt physics from episodes/<slug>/physics-spec.json into takes/*.f32.bin.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "render_contact_sheet",
    description: "Render a single 3x3 keyframe contact sheet (.cache/contact-sheet.png) for visual QA review.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "render_episode",
    description: "Stream a 60fps hardware WebCodecs MP4 export, run 6-check Mp4Probe, and promote publish-pack/.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "score_episode",
    description: "Run the automated 12-point 6-Cues visual & audio quality scorecard (blank/flash/frozen, tonal range, flat-fill texture, -14 LUFS & <=1.5f hit-point sync).",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        sampleFps: { type: "number" },
      },
    },
  },
  {
    name: "poll_studio_jobs",
    description: "Inspect, claim, or complete queued 'Build my film' requests from .studio-job-queue.json.",
    inputSchema: {
      type: "object",
      properties: {
        claim: { type: "boolean" },
        completeJobId: { type: "string" },
      },
    },
  },
  {
    name: "film_intent_prompt",
    description:
      "Get the universal Film Intent prompt (mehan.film_intent/v2) for an idea. Answer it yourself, then call apply_film_intent with your JSON. Write intent only: no cameras, coordinates, colours or timings.",
    inputSchema: {
      type: "object",
      required: ["idea"],
      properties: {
        idea: { type: "string" },
        lang: { type: "string", enum: ["en", "id"] },
        aspect: { type: "string", enum: ["16:9", "9:16", "1:1"] },
        duration: { type: "string", enum: ["test8s", "short15s", "standard", "full60s"] },
      },
    },
  },
  {
    name: "apply_film_intent",
    description:
      "Validate a Film Intent (object or reply text; tolerant of aliases and formatting slips) and build the film into episodes/<slug>/. Omit slug to create a new film. Returns every auto-fix and, if meaning is missing, a repair prompt.",
    inputSchema: {
      type: "object",
      required: ["intent"],
      properties: {
        intent: { type: ["object", "string"] },
        slug: { type: "string" },
        idea: { type: "string" },
      },
    },
  },
  {
    name: "save_story_brief",
    description: "Validate and persist Stage 1 Story Brief (episodes/<slug>/01-story-brief.json) in the unified 6-stage pipeline.",
    inputSchema: {
      type: "object",
      required: ["slug", "brief"],
      properties: {
        slug: { type: "string" },
        brief: { type: "object" },
      },
    },
  },
  {
    name: "save_world_kit",
    description: "Validate and persist Stage 2 Declarative WorldKit (episodes/<slug>/02-world-kit.json) with 3D S-curve splines, signboards, foliage, weather & god-rays.",
    inputSchema: {
      type: "object",
      required: ["slug", "worldKit"],
      properties: {
        slug: { type: "string" },
        worldKit: { type: "object" },
      },
    },
  },
  {
    name: "compile_sculta_asset",
    description: "Compile a watertight multi-part Sculta-Pipe 3D hero asset script into custom-library/asset-bank/ (.glb).",
    inputSchema: {
      type: "object",
      required: ["assetId", "script"],
      properties: {
        assetId: { type: "string" },
        titleEn: { type: "string" },
        script: { type: "string" },
        category: { type: "string" },
      },
    },
  },
] as const;

export async function handleMcpJsonRpcRequest(
  req: JsonRpcRequest,
  workspaceDir: string,
): Promise<JsonRpcResponse | null> {
  if (req.method === "notifications/initialized" || req.id === undefined) {
    return null;
  }

  try {
    if (req.method === "ping") {
      return {
        jsonrpc: "2.0",
        id: req.id ?? null,
        result: {},
      };
    }

    if (req.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id: req.id ?? null,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "mehan-studio", version: "0.1.0" },
        },
      };
    }

    if (req.method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id: req.id ?? null,
        result: { tools: MCP_TOOLS_MANIFEST },
      };
    }

    if (req.method === "tools/call") {
      const toolName = String(req.params?.name ?? "");
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

      let payload: unknown;
      switch (toolName) {
        case "list_episodes":
          payload = runListEpisodesCommand(workspaceDir);
          break;
        case "read_word_digest":
          payload = runReadWordDigestCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "catalog_search":
        case "query_catalog":
          payload = runCatalogCommand(String(args.query ?? ""), workspaceDir);
          break;
        case "lint_episode":
          payload = runLintCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "patch_scene":
          payload = runPatchSceneCommand({
            workspaceDir,
            slug: String(args.slug ?? ""),
            operations: (args.operations as ScenePatchOperation[]) ?? [],
            baseSha256: typeof args.baseSha256 === "string" ? args.baseSha256 : undefined,
            unlock: Boolean(args.unlock),
          });
          break;
        case "align_episode":
          payload = runAlignCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "bake_physics":
          payload = await runBakeCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "render_contact_sheet":
          payload = await runContactSheetCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "render_episode":
          payload = await runRenderCommand(workspaceDir, String(args.slug ?? ""));
          break;
        case "score_episode":
          payload = await runScoreCommand(
            workspaceDir,
            String(args.slug ?? ""),
            typeof args.sampleFps === "number" ? args.sampleFps : undefined,
          );
          break;
        case "poll_studio_jobs":
          payload = runPollStudioJobsCommand(workspaceDir, {
            claim: Boolean(args.claim),
            completeJobId:
              typeof args.completeJobId === "string" ? args.completeJobId : undefined,
          });
          break;
        case "film_intent_prompt": {
          const lang = args.lang === "id" ? "id" : "en";
          const aspect = args.aspect === "9:16" || args.aspect === "1:1" ? args.aspect : "16:9";
          const duration =
            args.duration === "test8s" || args.duration === "short15s" || args.duration === "full60s"
              ? args.duration
              : "standard";
          payload = { prompt: runIntentPromptCommand({ idea: String(args.idea ?? ""), lang, aspect, duration }) };
          break;
        }
        case "apply_film_intent": {
          const reply = typeof args.intent === "string" ? args.intent : JSON.stringify(args.intent ?? {});
          payload = runIntentApplyCommand({
            workspaceDir,
            reply,
            ...(typeof args.slug === "string" && args.slug.trim() ? { slug: args.slug.trim() } : {}),
            ...(typeof args.idea === "string" ? { idea: args.idea } : {}),
          });
          break;
        }
        case "save_story_brief": {
          const slug = String(args.slug ?? "").trim();
          // resolveEpisodeDir rejects slugs like "../.." that would write outside episodes/.
          const epDir = resolveEpisodeDir(workspaceDir, slug);
          mkdirSync(epDir, { recursive: true });
          const validated = StoryBriefV1Schema.parse(args.brief);
          const outPath = path.join(epDir, "01-story-brief.json");
          writeFileSync(outPath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
          payload = { ok: true, slug, path: outPath, beatsCount: validated.beats.length };
          break;
        }
        case "save_world_kit": {
          const slug = String(args.slug ?? "").trim();
          const epDir = resolveEpisodeDir(workspaceDir, slug);
          mkdirSync(epDir, { recursive: true });
          const validated = WorldKitV1Schema.parse(args.worldKit);
          const outPath = path.join(epDir, "02-world-kit.json");
          writeFileSync(outPath, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
          payload = {
            ok: true,
            slug,
            path: outPath,
            splinesCount: validated.gradeSplines.length,
            signboardsCount: validated.signboards.length,
          };
          break;
        }
        case "compile_sculta_asset": {
          const rawId = sanitizeLocalBankAssetId(String(args.assetId ?? "sculta-prop"));
          const script = String(args.script ?? "").trim();
          const built = buildHeroAssetWithScultaSync({
            script,
            pinToWorkspaceDir: workspaceDir,
            assetId: rawId,
            titleEn: typeof args.titleEn === "string" ? args.titleEn : rawId,
            titleId: typeof args.titleEn === "string" ? args.titleEn : rawId,
            category:
              typeof args.category === "string" &&
              ["furniture", "laboratory", "nature", "street", "vehicle", "artifact"].includes(args.category)
                ? (args.category as "artifact")
                : "artifact",
          });
          payload = {
            ok: built.ok,
            assetId: rawId,
            byteLength: built.glbBytes?.byteLength ?? 0,
            stderr: built.stderr,
            catalogEntry: built.pinnedCatalogEntry,
          };
          break;
        }
        default:
          return {
            jsonrpc: "2.0",
            id: req.id ?? null,
            error: { code: -32601, message: `Unknown MCP tool '${toolName}'.` },
          };
      }

      return {
        jsonrpc: "2.0",
        id: req.id ?? null,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id: req.id ?? null,
      error: { code: -32601, message: `Unsupported JSON-RPC method '${req.method}'.` },
    };
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id: req.id ?? null,
      error: {
        code: -32000,
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

export function startMcpStdioServer(workspaceDir: string): void {
  // Guard MCP stdio JSON-RPC framing: redirect any incidental runtime console.log/info to stderr
  const writeStderr = (...args: unknown[]) => {
    process.stderr.write(`${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`);
  };
  console.log = writeStderr;
  console.info = writeStderr;

  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  let requestChain = Promise.resolve();

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) return;
    requestChain = requestChain.then(async () => {
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = await handleMcpJsonRpcRequest(req, workspaceDir);
        if (resp) {
          process.stdout.write(`${JSON.stringify(resp)}\n`);
        }
      } catch {
        // Ignore malformed non-JSON lines
      }
    });
  });
}
