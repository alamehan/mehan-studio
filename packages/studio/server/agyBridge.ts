import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface AgyStatusReport {
  connected: boolean;
  lsAddressPresent: boolean;
  queuedJobsCount: number;
}

export interface TriggerFilmBuildInput {
  workspaceDir: string;
  episodeSlug: string;
  prompt: string;
  autopilot: boolean;
}

export interface TriggerFilmBuildResult {
  mode: "antigravity_live" | "job_queue_fallback";
  conversationId?: string;
  jobId: string;
  cliCommandHint: string;
}

function readQueueJobs(workspaceDir: string): Array<Record<string, unknown>> {
  const queuePath = path.join(workspaceDir, ".studio-job-queue.json");
  if (!existsSync(queuePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(queuePath, "utf8")) as { jobs?: Array<Record<string, unknown>> };
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

export async function probeAntigravityBridge(workspaceDir: string): Promise<AgyStatusReport> {
  const lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS;
  const jobs = readQueueJobs(workspaceDir);
  if (!lsAddress) {
    return { connected: false, lsAddressPresent: false, queuedJobsCount: jobs.length };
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
          "x-codeium-csrf-token": process.env.ANTIGRAVITY_CSRF_TOKEN ?? "",
        },
        body: JSON.stringify({}),
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    return {
      connected: resp.status > 0,
      lsAddressPresent: true,
      queuedJobsCount: jobs.length,
    };
  } catch {
    return { connected: false, lsAddressPresent: true, queuedJobsCount: jobs.length };
  }
}

export async function triggerAntigravityFilmBuild(
  input: TriggerFilmBuildInput,
): Promise<TriggerFilmBuildResult> {
  const jobId = `job-${Date.now()}`;
  const cliCommandHint = `mstudio align ${input.episodeSlug} && mstudio lint ${input.episodeSlug}`;
  const lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS;

  if (lsAddress) {
    try {
      const promptBody = [
        `[Mehan Studio — ${input.autopilot ? "Autopilot" : "Co-Director"}]`,
        `Episode: episodes/${input.episodeSlug}/`,
        `Brief: ${input.prompt}`,
        "Follow skill 'mstudio-router' and respect userLockedPaths.",
        "Use universal environments ('open_horizon', 'coastal_water', 'planet_surface', 'forest_clearing', 'editorial_cyclorama', 'interior_room') without lab/car bias.",
        "For 3D props beyond the 26 built-in catalog archetypes, emit `source: { type: 'sand3d', query: '<physical object>' }` to resolve directly from the 100K Sand3D (CC-BY-4.0) library instead of building geometry from scratch.",
      ].join("\n");
      const resp = await fetch(
        `http://${lsAddress}/product.v1.ConversationService/CreateConversation`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-codeium-csrf-token": process.env.ANTIGRAVITY_CSRF_TOKEN ?? "",
          },
          body: JSON.stringify({ initialPrompt: promptBody }),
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
    status: "queued",
  });
  writeFileSync(
    path.join(input.workspaceDir, ".studio-job-queue.json"),
    `${JSON.stringify({ schemaVersion: 1, jobs }, null, 2)}\n`,
    "utf8",
  );

  return {
    mode: "job_queue_fallback",
    jobId,
    cliCommandHint,
  };
}
