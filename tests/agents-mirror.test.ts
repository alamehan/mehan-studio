import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildExpectedGeminiMirror } from "../scripts/build-skill-pack.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Monorepo Charter & Mirror Hygiene", () => {
  it("locks GEMINI.md 1:1 to AGENTS.md and keeps AGENTS.md within <800 token budget", () => {
    const agentsPath = path.join(repoRoot, "AGENTS.md");
    const geminiPath = path.join(repoRoot, "GEMINI.md");
    expect(existsSync(agentsPath)).toBe(true);
    expect(existsSync(geminiPath)).toBe(true);

    const agentsText = readFileSync(agentsPath, "utf8").replace(/\r\n/g, "\n");
    const geminiText = readFileSync(geminiPath, "utf8").replace(/\r\n/g, "\n");
    expect(geminiText).toBe(buildExpectedGeminiMirror(agentsText));

    const estimatedTokens = Math.ceil(Buffer.byteLength(agentsText, "utf8") / 4);
    expect(estimatedTokens).toBeLessThan(800);
  });

  it("keeps starter-workspace always-on rule & skill frontmatter footprint <1,500 tokens", () => {
    const starterRoot = path.join(repoRoot, "templates", "starter-workspace");
    const rootAgents = readFileSync(path.join(starterRoot, "AGENTS.md"), "utf8");
    const epAgents = readFileSync(path.join(starterRoot, "episodes", "AGENTS.md"), "utf8");
    expect(Buffer.byteLength(epAgents, "utf8")).toBeLessThan(24 * 1024);

    const totalIdleBytes = Buffer.byteLength(rootAgents, "utf8") + Buffer.byteLength(epAgents, "utf8") + 1600;
    expect(Math.ceil(totalIdleBytes / 4)).toBeLessThan(1500);
  });

  it("leaks zero machine-specific drive paths in tracked docs, configs, or lock manifests", () => {
    const checkTargets = [
      "AGENTS.md",
      "GEMINI.md",
      "THIRD_PARTY_NOTICES.md",
      "brand.config.json",
      "docs/MASTER-CHARTER.md",
      "docs/EXECUTION-BLUEPRINT.md",
      "packages/ui/vendor/ds-sync.lock.json",
    ];
    for (const rel of checkTargets) {
      const text = readFileSync(path.join(repoRoot, rel), "utf8");
      expect(text, `Leaked path in ${rel}`).not.toMatch(/[A-Za-z]:\\/);
      expect(text, `Leaked user path in ${rel}`).not.toMatch(/\/Users\/|C:\/Users|Elabram/i);
    }
  });
});
