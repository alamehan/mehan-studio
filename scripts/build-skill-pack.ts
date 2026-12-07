import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface BrandConfig {
  brandId: string;
  displayName: string;
  npmScope: string;
  cliBin: string;
  cliAlias: string;
  defaultPort: number;
  defaultStyleId: string;
  defaultCanvasFormat: string;
}

interface SkillPackManifest {
  schemaVersion: 1;
  rules: Array<{ id: string; description: string; body: string }>;
  skills: Array<{ id: string; description: string; steps: string[] }>;
}

const GENERATED_MIRROR_HEADER = "<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->\n\n";

export function buildExpectedGeminiMirror(agentsMdContent: string): string {
  const normalized = agentsMdContent.replace(/\r\n/g, "\n").trimEnd();
  return `${GENERATED_MIRROR_HEADER}${normalized}\n`;
}

export function buildSkillPack(repoRoot: string): {
  geminiMirrorPath: string;
  starterWorkspaceDir: string;
  alwaysOnBytes: number;
  estimatedAlwaysOnTokens: number;
} {
  const brand = JSON.parse(readFileSync(path.join(repoRoot, "brand.config.json"), "utf8")) as BrandConfig;
  const manifest = JSON.parse(
    readFileSync(path.join(repoRoot, "skills-src", "manifest.json"), "utf8"),
  ) as SkillPackManifest;
  const agentsMd = readFileSync(path.join(repoRoot, "AGENTS.md"), "utf8");

  // 1. Sync root GEMINI.md 1:1 from AGENTS.md
  const geminiMirrorPath = path.join(repoRoot, "GEMINI.md");
  writeFileSync(geminiMirrorPath, buildExpectedGeminiMirror(agentsMd), "utf8");

  // 2. Generate templates/starter-workspace
  const starterDir = path.join(repoRoot, "templates", "starter-workspace");
  mkdirSync(path.join(starterDir, "custom-library", "props"), { recursive: true });
  mkdirSync(path.join(starterDir, "custom-library", "styles"), { recursive: true });
  mkdirSync(path.join(starterDir, "episodes"), { recursive: true });
  mkdirSync(path.join(starterDir, ".agents", "rules"), { recursive: true });
  mkdirSync(path.join(starterDir, ".agents", "skills"), { recursive: true });

  const starterGitignore = `# ${brand.displayName} workspace transient files
node_modules/
.cache/
.mehan-studio/cache/
**/.history/
**/.active-context.json
**/.studio-job-queue.json
**/*.part.mp4
**/*.part.webm
**/publish-pack/
*.onnx
*.onnx.data
.DS_Store
Thumbs.db
`;
  writeFileSync(path.join(starterDir, "_gitignore"), starterGitignore, "utf8");

  const rootBuyerAgentsMd = `# ${brand.displayName} Workspace Router

Use \`${brand.cliBin}\` (or MCP server \`${brand.brandId}\`) to create and co-direct episodes inside \`episodes/<slug>/\`.
- Activate skill \`mstudio-router\` when asked to create, revise, or export a short film.
- Respect \`channel-brand.json\` defaults (\`styleId\`, \`canvasFormat\`) unless overridden per episode.
- Never overwrite paths listed in an episode's \`userLockedPaths\`.
`;
  writeFileSync(path.join(starterDir, "AGENTS.md"), rootBuyerAgentsMd, "utf8");

  const episodesAgentsMd = `# Episode Authoring Rules (\`episodes/*\`)

1. Keep \`90%\` of staging declarative in \`scene.json\` (\`<5 KB\`) using semantic placements and \`word[i]\` / \`sec\` anchors.
2. Read \`word-digest.txt\` (not raw \`word-map.json\` float arrays) when timing cuts and SFX cues.
3. Keep custom \`beats/*.ts\` and \`props/*.ts\` deterministic (\`renderAt(t)\`) and style-portable via \`ctx.material(role)\`.
4. Run \`${brand.cliBin} lint <slug>\` (\`0\` tokens) before generating a single \`3x3\` contact sheet.
`;
  writeFileSync(path.join(starterDir, "episodes", "AGENTS.md"), episodesAgentsMd, "utf8");

  const mcpConfig = {
    mcpServers: {
      [brand.brandId]: {
        command: brand.cliBin,
        args: ["mcp"],
      },
    },
  };
  writeFileSync(path.join(starterDir, "mcp_config.json"), `${JSON.stringify(mcpConfig, null, 2)}\n`, "utf8");

  const channelBrand = {
    schemaVersion: 1,
    channelName: "My Studio Channel",
    defaultStyleId: brand.defaultStyleId,
    defaultCanvasFormat: brand.defaultCanvasFormat,
    defaultEpisodeLang: "en",
    narratorVoiceId: "phonon-en-default",
  };
  writeFileSync(path.join(starterDir, "channel-brand.json"), `${JSON.stringify(channelBrand, null, 2)}\n`, "utf8");

  let alwaysOnBytes = Buffer.byteLength(rootBuyerAgentsMd, "utf8") + Buffer.byteLength(episodesAgentsMd, "utf8");

  for (const rule of manifest.rules) {
    const ruleMd = `---
trigger: model_decision
description: ${rule.description}
---

# ${rule.id}

${rule.body}
`;
    writeFileSync(path.join(starterDir, ".agents", "rules", `${rule.id}.md`), ruleMd, "utf8");
    // Only frontmatter description is scanned in idle context for model_decision rules
    alwaysOnBytes += Buffer.byteLength(rule.id + rule.description, "utf8") + 32;
  }

  for (const skill of manifest.skills) {
    const skillDir = path.join(starterDir, ".agents", "skills", skill.id);
    mkdirSync(skillDir, { recursive: true });
    const stepsList = skill.steps.map((s, idx) => `${idx + 1}. ${s}`).join("\n");
    const skillMd = `---
name: ${skill.id}
description: ${skill.description}
---

# ${skill.id}

${stepsList}
`;
    writeFileSync(path.join(skillDir, "SKILL.md"), skillMd, "utf8");
    // Antigravity loads only YAML frontmatter (name + description) at session idle
    alwaysOnBytes += Buffer.byteLength(`name: ${skill.id}\ndescription: ${skill.description}\n`, "utf8");
  }

  const estimatedAlwaysOnTokens = Math.ceil(alwaysOnBytes / 4);
  return {
    geminiMirrorPath,
    starterWorkspaceDir: starterDir,
    alwaysOnBytes,
    estimatedAlwaysOnTokens,
  };
}

const isDirectCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const out = buildSkillPack(repoRoot);
  console.log(
    `[build:skills] Synced GEMINI.md & starter-workspace (${out.alwaysOnBytes} idle bytes, ~${out.estimatedAlwaysOnTokens} tokens)`,
  );
}
