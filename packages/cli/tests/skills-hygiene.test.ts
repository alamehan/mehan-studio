import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  handleMcpJsonRpcRequest,
  resolveEpisodeDir,
  runInitCommand,
  runUpgradeCommand,
} from "../src/index.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("@mehan-studio/cli — Workspace Init, Upgrade Safety, Path Traversal & MCP Server", () => {
  it("scaffolds buyer workspace (.gitignore + alamehan-sand-locomotive), executes MCP tools, and upgrades with 0 episode diffs", async () => {
    const ws = mkdtempSync(path.join(os.tmpdir(), "ms-cli-ws-"));
    tempDirs.push(ws);

    // 1. mstudio init
    const initRes = runInitCommand(ws);
    expect(existsSync(path.join(ws, ".gitignore"))).toBe(true);
    expect(existsSync(path.join(ws, "_gitignore"))).toBe(false);
    expect(initRes.createdStarterEpisode).toBe("alamehan-sand-locomotive");
    expect(existsSync(path.join(ws, "episodes", "alamehan-sand-locomotive", "01-story-brief.json"))).toBe(true);
    expect(existsSync(path.join(ws, "episodes", "alamehan-sand-locomotive", "02-world-kit.json"))).toBe(true);

    // 2. Reject path traversal slugs
    expect(() => resolveEpisodeDir(ws, "../outside")).toThrow(/Invalid episode slug/);

    // 3. MCP initialize + tools/list + lint_episode + align_episode + patch_scene
    const initMcp = await handleMcpJsonRpcRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, ws);
    expect((initMcp?.result as any).serverInfo.name).toBe("mehan-studio");

    const listMcp = await handleMcpJsonRpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, ws);
    expect((listMcp?.result as any).tools.length).toBeGreaterThanOrEqual(10);

    const alignMcp = await handleMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "align_episode", arguments: { slug: "alamehan-sand-locomotive" } },
      },
      ws,
    );
    expect(alignMcp?.error).toBeUndefined();

    const lintMcp = await handleMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "lint_episode", arguments: { slug: "alamehan-sand-locomotive" } },
      },
      ws,
    );
    const lintPayload = JSON.parse((lintMcp?.result as any).content[0].text);
    expect(lintPayload.ok).toBe(true);

    // 4. Customize user files & verify `mstudio upgrade` leaves episodes/, custom-library/, channel-brand.json 100% untouched
    const customChannelJson = '{"schemaVersion":1,"channelName":"User Custom Brand","defaultStyleId":"ink-storybook"}\n';
    writeFileSync(path.join(ws, "channel-brand.json"), customChannelJson, "utf8");
    const customPropText = "// user custom prop\n";
    writeFileSync(path.join(ws, "custom-library", "props", "my-prop.ts"), customPropText, "utf8");
    const beforeSceneBytes = readFileSync(path.join(ws, "episodes", "alamehan-sand-locomotive", "scene.json"), "utf8");

    // Simulate stale .agents rule and run upgrade
    writeFileSync(path.join(ws, "AGENTS.md"), "stale router", "utf8");
    await runUpgradeCommand(ws);

    expect(readFileSync(path.join(ws, "AGENTS.md"), "utf8")).not.toBe("stale router");
    expect(readFileSync(path.join(ws, "channel-brand.json"), "utf8")).toBe(customChannelJson);
    expect(readFileSync(path.join(ws, "custom-library", "props", "my-prop.ts"), "utf8")).toBe(customPropText);
    expect(readFileSync(path.join(ws, "episodes", "alamehan-sand-locomotive", "scene.json"), "utf8")).toBe(beforeSceneBytes);
  });
});
