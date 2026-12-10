import http from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { probeAntigravityBridge, triggerAntigravityFilmBuild } from "@mehan-studio/studio";
import { afterEach, describe, expect, it } from "vitest";
import {
  handleMcpJsonRpcRequest,
  runInitCommand,
  runPollStudioJobsCommand,
} from "../src/index.js";

const tempDirs: string[] = [];

afterEach(() => {
  delete process.env.ANTIGRAVITY_LS_ADDRESS;
  delete process.env.ANTIGRAVITY_PORT;
  delete process.env.ANTIGRAVITY_CSRF_TOKEN;
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("Wave 5 — Antigravity Lazy ACP Bridge Security, MCP Job Queue & Score Tool Registration", () => {
  it("enforces loopback SSRF & HTTP auth checks on ANTIGRAVITY_LS_ADDRESS, handles MCP ping, and supports poll_studio_jobs claim/complete", async () => {
    const ws = mkdtempSync(path.join(os.tmpdir(), "ms-wave5-agy-"));
    tempDirs.push(ws);
    runInitCommand(ws);

    // 1. Non-loopback host in ANTIGRAVITY_LS_ADDRESS must be rejected (never dialed)
    process.env.ANTIGRAVITY_LS_ADDRESS = "evil.example.com:8080";
    const status = await probeAntigravityBridge(ws);
    expect(status.connected).toBe(false);
    expect(status.lsAddressPresent).toBe(false);
    expect(status.mode).toBe("standalone_queue");

    // 1b. Unauthenticated loopback 403 must report connected: false, while 400 (valid endpoint/auth, empty body) reports connected: true
    let nextMockStatus = 403;
    const mockLs = http.createServer((_req, res) => {
      res.writeHead(nextMockStatus, { "Content-Type": "application/json" });
      res.end("{}");
    });
    await new Promise<void>((resolve) => mockLs.listen(0, "127.0.0.1", () => resolve()));
    try {
      const port = (mockLs.address() as AddressInfo).port;
      process.env.ANTIGRAVITY_LS_ADDRESS = `127.0.0.1:${port}`;
      const unauth = await probeAntigravityBridge(ws);
      expect(unauth.connected).toBe(false);

      nextMockStatus = 400;
      const authed = await probeAntigravityBridge(ws);
      expect(authed.connected).toBe(true);
    } finally {
      mockLs.close();
      process.env.ANTIGRAVITY_LS_ADDRESS = "evil.example.com:8080";
    }

    // 2. Write active context & selection sketch note, then trigger build -> falls back cleanly to `.studio-job-queue.json`
    const epDir = path.join(ws, "episodes", "alamehan-sand-locomotive");
    writeFileSync(
      path.join(epDir, ".active-context.json"),
      JSON.stringify({
        schemaVersion: 1,
        episodeSlug: "alamehan-sand-locomotive",
        playheadSec: 3.4,
        selectedObjectId: "blue-loco-s1",
        activeStyleId: "cinema-3d",
      }),
      "utf8",
    );
    writeFileSync(
      path.join(epDir, "selection.json"),
      JSON.stringify({
        schemaVersion: 1,
        episodeSlug: "alamehan-sand-locomotive",
        updatedAtIso: "2026-12-07T00:00:00.000Z",
        annotations: [
          {
            id: "ann-1",
            atSec: 3.4,
            kind: "box",
            boundsNormalized: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
            points: [],
            hitObjectIds: ["blue-loco-s1"],
            note: "Zoom closer on the golden sand hopper",
          },
        ],
      }),
      "utf8",
    );

    const queued = await triggerAntigravityFilmBuild({
      workspaceDir: ws,
      episodeSlug: "alamehan-sand-locomotive",
      prompt: "Make the camera reveal more dramatic",
      autopilot: true,
    });
    expect(queued.mode).toBe("job_queue_fallback");
    expect(queued.cliCommandHint).toContain("mstudio score alamehan-sand-locomotive");

    const queueJson = JSON.parse(readFileSync(path.join(ws, ".studio-job-queue.json"), "utf8"));
    expect(queueJson.jobs).toHaveLength(1);
    expect(queueJson.jobs[0].selectionNotes[0]).toContain("Zoom closer on the golden sand hopper");

    // 3. Exercise MCP `ping` + `tools/list` (verifying `score_episode` & `poll_studio_jobs`) + claim & complete lifecycle
    const pingResp = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: 9, method: "ping" },
      ws,
    );
    expect(pingResp).toEqual({ jsonrpc: "2.0", id: 9, result: {} });

    const toolsResp = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: 10, method: "tools/list" },
      ws,
    );
    const toolNames = ((toolsResp?.result as any).tools as Array<{ name: string }>).map(
      (t) => t.name,
    );
    expect(toolNames).toContain("score_episode");
    expect(toolNames).toContain("poll_studio_jobs");

    const claimed = runPollStudioJobsCommand(ws, { claim: true });
    expect(claimed.claimedJob?.id).toBe(queued.jobId);
    expect(claimed.pendingCount).toBe(0);

    const completed = runPollStudioJobsCommand(ws, { completeJobId: queued.jobId });
    expect(completed.pendingCount).toBe(0);
    const finalQueue = JSON.parse(readFileSync(path.join(ws, ".studio-job-queue.json"), "utf8"));
    expect(finalQueue.jobs[0].status).toBe("completed");
  });
});
