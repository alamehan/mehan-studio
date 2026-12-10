import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { formatCompactMotionPromptIndex } from "@mehan-studio/assets-core";
import type { AssetAssemblyPolicy, PipelineStageId } from "@mehan-studio/schema";

export interface AgyStatusReport {
  mode: "antigravity" | "standalone_queue";
  connected: boolean;
  lsAddressPresent: boolean;
  lsAddress?: string;
  queuedJobsCount: number;
}

export interface StudioQueuedJob {
  id: string;
  createdAtIso: string;
  updatedAtIso?: string;
  episodeSlug: string;
  prompt: string;
  autopilot: boolean;
  pipelineStage?: PipelineStageId;
  assetPolicy?: AssetAssemblyPolicy;
  status: "queued" | "claimed" | "completed";
  activeContext?: Record<string, unknown>;
  selectionNotes?: string[];
}

export interface TriggerFilmBuildInput {
  workspaceDir: string;
  episodeSlug: string;
  prompt: string;
  autopilot: boolean;
  pipelineStage?: PipelineStageId;
  assetPolicy?: AssetAssemblyPolicy;
}

export interface TriggerFilmBuildResult {
  mode: "antigravity_live" | "job_queue_fallback";
  conversationId?: string;
  jobId: string;
  cliCommandHint: string;
}

const LOOPBACK_HOST_RX = /^(127\.0\.0\.1|localhost|\[::1\]):(\d{2,5})$/i;

function resolveLoopbackLsConfig(workspaceDir: string): {
  lsAddress: string | null;
  csrfToken: string;
} {
  let candidateAddr = process.env.ANTIGRAVITY_LS_ADDRESS?.trim() ?? "";
  let csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN?.trim() ?? "";

  if (!candidateAddr && process.env.ANTIGRAVITY_PORT) {
    candidateAddr = `127.0.0.1:${process.env.ANTIGRAVITY_PORT.trim()}`;
  }

  if (!candidateAddr) {
    const localBridgePath = path.join(workspaceDir, ".mehan-studio", "agy-bridge.json");
    if (existsSync(localBridgePath)) {
      try {
        const parsed = JSON.parse(readFileSync(localBridgePath, "utf8")) as {
          lsAddress?: string;
          csrfToken?: string;
        };
        if (typeof parsed.lsAddress === "string") candidateAddr = parsed.lsAddress.trim();
        if (!csrfToken && typeof parsed.csrfToken === "string") csrfToken = parsed.csrfToken.trim();
      } catch {
        // Ignore malformed optional discovery file
      }
    }
  }

  if (!candidateAddr || !LOOPBACK_HOST_RX.test(candidateAddr)) {
    return { lsAddress: null, csrfToken: "" };
  }
  return { lsAddress: candidateAddr, csrfToken };
}

function readQueueJobs(workspaceDir: string): StudioQueuedJob[] {
  const queuePath = path.join(workspaceDir, ".studio-job-queue.json");
  if (!existsSync(queuePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(queuePath, "utf8")) as { jobs?: StudioQueuedJob[] };
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

function writeQueueJobs(workspaceDir: string, jobs: readonly StudioQueuedJob[]): void {
  mkdirSync(workspaceDir, { recursive: true });
  const finalPath = path.join(workspaceDir, ".studio-job-queue.json");
  const tmpPath = `${finalPath}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(
    tmpPath,
    `${JSON.stringify({ schemaVersion: 1, jobs }, null, 2)}\n`,
    "utf8",
  );
  renameSync(tmpPath, finalPath);
}

function loadCompactEpisodeContext(
  workspaceDir: string,
  episodeSlug: string,
): { activeContext?: Record<string, unknown>; selectionNotes: string[] } {
  const epDir = path.join(workspaceDir, "episodes", episodeSlug);
  let activeContext: Record<string, unknown> | undefined;
  const selectionNotes: string[] = [];

  const ctxPath = path.join(epDir, ".active-context.json");
  if (existsSync(ctxPath)) {
    try {
      activeContext = JSON.parse(readFileSync(ctxPath, "utf8")) as Record<string, unknown>;
    } catch {
      activeContext = undefined;
    }
  }

  const selPath = path.join(epDir, "selection.json");
  if (existsSync(selPath)) {
    try {
      const sel = JSON.parse(readFileSync(selPath, "utf8")) as {
        annotations?: Array<{ atSec?: number; note?: string; hitObjectIds?: string[] }>;
      };
      for (const ann of (sel.annotations ?? []).slice(-3)) {
        if (ann.note) {
          const targetTag =
            ann.hitObjectIds && ann.hitObjectIds.length > 0
              ? ` [${ann.hitObjectIds.join(",")}]`
              : "";
          selectionNotes.push(`@${(ann.atSec ?? 0).toFixed(2)}s${targetTag}: ${ann.note}`);
        }
      }
    } catch {
      // Ignore malformed selection file
    }
  }

  return { ...(activeContext ? { activeContext } : {}), selectionNotes };
}

export async function probeAntigravityBridge(workspaceDir: string): Promise<AgyStatusReport> {
  const { lsAddress, csrfToken } = resolveLoopbackLsConfig(workspaceDir);
  const pendingJobs = readQueueJobs(workspaceDir).filter((j) => j.status === "queued");
  if (!lsAddress) {
    return {
      mode: "standalone_queue",
      connected: false,
      lsAddressPresent: false,
      queuedJobsCount: pendingJobs.length,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 250);
    const resp = await fetch(
      `http://${lsAddress}/product.v1.ConversationService/GetConversation`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-codeium-csrf-token": csrfToken,
        },
        body: JSON.stringify({}),
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    // Authenticated Connect/gRPC GetConversation({}) returns 200 OK or 400 InvalidArgument (missing id),
    // whereas 401/403/404/5xx indicates invalid CSRF or an unrelated localhost service.
    const connected = resp.ok || resp.status === 400;
    return {
      mode: connected ? "antigravity" : "standalone_queue",
      connected,
      lsAddressPresent: true,
      lsAddress,
      queuedJobsCount: pendingJobs.length,
    };
  } catch {
    return {
      mode: "standalone_queue",
      connected: false,
      lsAddressPresent: true,
      lsAddress,
      queuedJobsCount: pendingJobs.length,
    };
  }
}

export async function triggerAntigravityFilmBuild(
  input: TriggerFilmBuildInput,
): Promise<TriggerFilmBuildResult> {
  const jobId = `job-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const cliCommandHint = `mstudio align ${input.episodeSlug} && mstudio lint ${input.episodeSlug} && mstudio score ${input.episodeSlug}`;
  const { lsAddress, csrfToken } = resolveLoopbackLsConfig(input.workspaceDir);
  const ctx = loadCompactEpisodeContext(input.workspaceDir, input.episodeSlug);

  if (lsAddress) {
    try {
      const policy = input.assetPolicy ?? "smart_hybrid";
      const policyDirective =
        policy === "local_only"
          ? "AssetPolicy=local_only: STRICTLY use only the 75 built-in catalog `.glb` props and pinned `custom-library/asset-bank/` entries (`source: { type: 'catalog', assetId }`). Do NOT emit `sand3d` network queries or custom `defineProp` code."
          : policy === "custom_code"
            ? "AssetPolicy=custom_code: Prefer Local Bank `.glb`s first, allow `sand3d` Hub or `defineProp` custom modules when needed."
            : "AssetPolicy=smart_hybrid (Recommended): Match the 75+ Local Asset Bank `.glb` props first (`mstudio catalog`), and only emit `source: { type: 'sand3d', query: '<english noun>' }` when a key story object is missing locally.";

      const stageDirective = input.pipelineStage
        ? `PipelineStage=${input.pipelineStage}: Execute ONLY Stage '${input.pipelineStage}' of the 6-stage Mehan Studio pipeline (story -> world -> assets -> scene -> voice -> qa) while preserving all other stage files untouched.`
        : "PipelineMode=end-to-end: Follow the unified 6-stage pipeline (01-story-brief.json -> 02-world-kit.json -> Asset Bank / Sculta -> scene.json -> Neural Voice -> 2s Shot Stills QA).";

      const promptLines = [
        `[Mehan Studio — ${input.autopilot ? "Autopilot" : "Co-Director"}${input.pipelineStage ? ` · Stage: ${input.pipelineStage}` : ""}]`,
        `Episode: episodes/${input.episodeSlug}/`,
        `Brief: ${input.prompt}`,
        stageDirective,
        policyDirective,
        ...(ctx.activeContext
          ? [
              `ActiveStage: playhead=${String(ctx.activeContext.playheadSec ?? 0)}s style=${String(ctx.activeContext.activeStyleId ?? "cinema-3d")} selected=${String(ctx.activeContext.selectedObjectId ?? "none")}`,
            ]
          : []),
        ...(ctx.selectionNotes.length > 0
          ? [`SketchNotes: ${ctx.selectionNotes.join(" | ")}`]
          : []),
        "Follow skill 'mstudio-router' and respect userLockedPaths.",
        "Available StylePacks: 'cinema-3d' (default SegmentZero look), 'illustrated-2d', 'ink-storybook', 'pixel-diorama'.",
        "Cast Family: ALWAYS use rigStyle 'alamehan' (Alamehan Hero) & 'alamehan_npc' (modular Neutral NPC with accentColor + accessory). NEVER use stickman or mannequin.",
        "World Builders: 'railway_pass', 'valley_corridor', 'open_horizon', 'coastal_water', 'forest_clearing', 'interior_room', 'exterior_road', 'exterior_trench', 'diorama_island', 'planet_surface', 'editorial_cyclorama', OR declarative 'environment.worldKit' (02-world-kit.json with 3D S-curve gradeSplines, signboards, painterly foliage, weather, godRays).",
        "SegmentZero Visual Features: telephoto_chase (FOV 23deg), coupled train cars (pathTravel.followOffsetM + alignPitch), localized cyan X-Ray cutaway (xrayBounds), live animated hudTrack (elevation_race_map, hero_stage_pill, gauge_meter, versus_bar, floating_counter), decals[], speechSpeed (1.18x).",
        formatCompactMotionPromptIndex(),
        `Verify via: ${cliCommandHint}`,
      ];
      const resp = await fetch(
        `http://${lsAddress}/product.v1.ConversationService/CreateConversation`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-codeium-csrf-token": csrfToken,
          },
          body: JSON.stringify({ initialPrompt: promptLines.join("\n") }),
        },
      );
      if (resp.ok) {
        const json = (await resp.json().catch(() => ({}))) as { conversationId?: string };
        return {
          mode: "antigravity_live",
          conversationId: json.conversationId ?? `agy-${jobId}`,
          jobId,
          cliCommandHint,
        };
      }
    } catch {
      // Fall back cleanly to local job queue
    }
  }

  const jobs = readQueueJobs(input.workspaceDir);
  jobs.push({
    id: jobId,
    createdAtIso: new Date().toISOString(),
    episodeSlug: input.episodeSlug,
    prompt: input.prompt,
    autopilot: input.autopilot,
    ...(input.pipelineStage ? { pipelineStage: input.pipelineStage } : {}),
    ...(input.assetPolicy ? { assetPolicy: input.assetPolicy } : {}),
    status: "queued",
    ...(ctx.activeContext ? { activeContext: ctx.activeContext } : {}),
    ...(ctx.selectionNotes.length > 0 ? { selectionNotes: ctx.selectionNotes } : {}),
  });
  writeQueueJobs(input.workspaceDir, jobs);

  return {
    mode: "job_queue_fallback",
    jobId,
    cliCommandHint,
  };
}
