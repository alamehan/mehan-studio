import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignEpisodeBeats,
  auditVoiceClipPcm,
  buildFlagshipShowcaseTemplates,
  decodeWavToStereo,
  runMathSafeZoneLinter,
  runRetentionGate,
  selectKokoroVoiceForBeat,
  synthesizeKokoroNeuralNode,
} from "../packages/pipeline/dist/index.js";

interface BrandConfig {
  brandId: string;
  displayName: string;
  npmScope: string;
  cliBin: string;
  cliAlias: string;
  defaultPort: number;
  defaultStyleId: string;
  defaultCanvasFormat: string;
  federation: {
    ecosystem: string;
    pillar: number;
    upstreamDesignSystem: string;
    upstreamSkills: string;
    showcaseHub: string;
  };
}

interface SkillPackManifest {
  schemaVersion: 1;
  rules: Array<{ id: string; description: string; body: string }>;
  skills: Array<{ id: string; description: string; steps: string[] }>;
}

const GENERATED_MIRROR_HEADER =
  "<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->\n\n";

export function buildExpectedGeminiMirror(agentsMdContent: string): string {
  const normalized = agentsMdContent.replace(/\r\n/g, "\n").trimEnd();
  return `${GENERATED_MIRROR_HEADER}${normalized}\n`;
}

async function buildFlagshipStarterEpisodes(repoRoot: string, starterDir: string): Promise<void> {
  const templates = buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: true });
  const activeSlugs = new Set(templates.map((t) => t.slug));
  const showcaseAudioRoot = path.join(repoRoot, "packages", "assets-core", "showcase-audio");
  const episodesRoot = path.join(starterDir, "episodes");

  for (const dirToPrune of [episodesRoot, showcaseAudioRoot]) {
    if (!existsSync(dirToPrune)) continue;
    for (const entry of readdirSync(dirToPrune, { withFileTypes: true })) {
      if (entry.isDirectory() && !activeSlugs.has(entry.name)) {
        rmSync(path.join(dirToPrune, entry.name), { recursive: true, force: true });
      }
    }
  }

  for (const tpl of templates) {
    const epDir = path.join(starterDir, "episodes", tpl.slug);
    const audioDir = path.join(epDir, "audio");
    const canonicalEpAudioDir = path.join(showcaseAudioRoot, tpl.slug);
    mkdirSync(audioDir, { recursive: true });
    mkdirSync(canonicalEpAudioDir, { recursive: true });

    writeFileSync(path.join(epDir, "script.md"), tpl.scriptMd, "utf8");
    writeFileSync(
      path.join(epDir, "01-story-brief.json"),
      `${JSON.stringify(tpl.storyBrief, null, 2)}\n`,
      "utf8",
    );
    writeFileSync(
      path.join(epDir, "02-world-kit.json"),
      `${JSON.stringify(tpl.worldKit, null, 2)}\n`,
      "utf8",
    );
    const scene = tpl.scene;
    const beatAudios = new Map<string, ReturnType<typeof decodeWavToStereo>>();

    for (let idx = 0; idx < scene.beats.length; idx += 1) {
      const b = scene.beats[idx]!;
      const canonicalWavPath = path.join(canonicalEpAudioDir, `${b.id}.wav`);
      const epWavPath = path.join(audioDir, `${b.id}.wav`);
      const voiceId = selectKokoroVoiceForBeat(scene, b, idx);

      // Synthesize via Kokoro-82M (`Apache-2.0`) with SHA-256 disk caching + `speechSpeed` pacing
      const synth = await synthesizeKokoroNeuralNode({
        rawScript: b.rawScript,
        lang: scene.episodeLang,
        voiceId,
        speed: scene.speechSpeed,
      });

      let wavBytes = synth.wavBytes;
      let stereo = synth.audio;

      // If air-gapped offline and pre-baked human showcase `.wav` is already committed in `packages/assets-core/showcase-audio/`, prefer it over draft fallback
      if (synth.engineUsed === "draft-fallback" && existsSync(canonicalWavPath)) {
        wavBytes = new Uint8Array(readFileSync(canonicalWavPath));
        stereo = decodeWavToStereo(wavBytes);
      } else {
        writeFileSync(canonicalWavPath, wavBytes);
      }

      const audit = auditVoiceClipPcm(stereo);
      if (!audit.ok) {
        throw new Error(
          `Showcase voice audit failed for ${tpl.slug}/${b.id} (${voiceId}): ${audit.issues.join(", ")}`,
        );
      }

      writeFileSync(epWavPath, wavBytes);
      beatAudios.set(b.id, stereo);
    }

    const aligned = alignEpisodeBeats({ scene, beatAudios });

    // Build-time zero-token verification so every showcase episode is guaranteed 100% lint-clean
    const spatial = runMathSafeZoneLinter(scene, aligned.wordMap);
    const retention = runRetentionGate(scene, aligned.wordMap);
    if (!spatial.ok || !retention.ok) {
      const errs = [
        ...spatial.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
        ...retention.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
      ];
      throw new Error(`Showcase episode ${tpl.slug} failed build-time lint: ${errs.join("; ")}`);
    }

    writeFileSync(path.join(epDir, "scene.json"), `${JSON.stringify(scene, null, 2)}\n`, "utf8");
    writeFileSync(
      path.join(epDir, "word-map.json"),
      `${JSON.stringify(aligned.wordMap, null, 2)}\n`,
      "utf8",
    );
    writeFileSync(path.join(epDir, "word-digest.txt"), aligned.wordDigestText, "utf8");
  }
}

function buildFederationManifest(repoRoot: string, brand: BrandConfig): void {
  const dsLockPath = path.join(repoRoot, "packages", "ui", "vendor", "ds-sync.lock.json");
  const dsLock = existsSync(dsLockPath)
    ? (JSON.parse(readFileSync(dsLockPath, "utf8")) as {
        bundleHash?: string;
        bundleSha256?: string;
      })
    : {};

  const rootPkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    version: string;
    description: string;
  };

  const federationDoc = {
    schemaVersion: 1,
    ecosystem: brand.federation.ecosystem,
    pillar: brand.federation.pillar,
    repoId: brand.brandId,
    displayName: brand.displayName,
    version: rootPkg.version,
    summaryEn:
      "Local-first Declarative 3D Short-Film Engine, Pluggable Visual Style System & Interactive Physics Studio.",
    summaryId:
      "Mesin Film Pendek 3D Deklaratif Lokal, Sistem Gaya Visual Pluggable & Studio Simulasi Fisika Interaktif.",
    licensePosture: "Commercial Single-Seat Engine License (0 GPL/LGPL/AGPL)",
    upstreamLocks: {
      designSystemRepo: brand.federation.upstreamDesignSystem,
      designSystemBundleSha256: dsLock.bundleHash ?? dsLock.bundleSha256 ?? "unverified",
      skillsRepo: brand.federation.upstreamSkills,
      showcaseHubRepo: brand.federation.showcaseHub,
    },
    entrypoints: {
      cliBin: brand.cliBin,
      cliAlias: brand.cliAlias,
      studioPort: brand.defaultPort,
      releaseBundleGlob: "release/mehan-studio-bundle-v*.tgz",
    },
    launchStylePacks: [
      "cinema-3d",
      "illustrated-2d",
      "ink-storybook",
      "pixel-diorama",
      "whitebox-lab",
    ],
  };

  writeFileSync(
    path.join(repoRoot, "federation.manifest.json"),
    `${JSON.stringify(federationDoc, null, 2)}\n`,
    "utf8",
  );
}

export async function buildSkillPack(repoRoot: string): Promise<{
  geminiMirrorPath: string;
  starterWorkspaceDir: string;
  alwaysOnBytes: number;
  estimatedAlwaysOnTokens: number;
}> {
  const brand = JSON.parse(
    readFileSync(path.join(repoRoot, "brand.config.json"), "utf8"),
  ) as BrandConfig;
  const manifest = JSON.parse(
    readFileSync(path.join(repoRoot, "skills-src", "manifest.json"), "utf8"),
  ) as SkillPackManifest;
  const agentsMd = readFileSync(path.join(repoRoot, "AGENTS.md"), "utf8");

  // 1. Sync root GEMINI.md 1:1 from AGENTS.md
  const geminiMirrorPath = path.join(repoRoot, "GEMINI.md");
  writeFileSync(geminiMirrorPath, buildExpectedGeminiMirror(agentsMd), "utf8");

  // 2. Sync Portfolio V5 Federation Metadata Hook
  buildFederationManifest(repoRoot, brand);

  // 3. Generate templates/starter-workspace
  const starterDir = path.join(repoRoot, "templates", "starter-workspace");
  mkdirSync(path.join(starterDir, "custom-library", "props"), { recursive: true });
  mkdirSync(path.join(starterDir, "custom-library", "styles"), { recursive: true });
  mkdirSync(path.join(starterDir, "episodes"), { recursive: true });
  mkdirSync(path.join(starterDir, ".agents", "rules"), { recursive: true });
  mkdirSync(path.join(starterDir, ".agents", "skills"), { recursive: true });

  writeFileSync(path.join(starterDir, "custom-library", "props", ".gitkeep"), "", "utf8");
  writeFileSync(path.join(starterDir, "custom-library", "styles", ".gitkeep"), "", "utf8");

  const starterGitignore = `# ${brand.displayName} workspace transient files
node_modules/
.cache/
.mehan-studio/
custom-library/asset-bank/
custom-library/motion-bank/
custom-library/sand3d/
custom-library/sand3d-vault/
custom-library/sand3d-packs/
**/*.s3dpack
**/*.s3didx
**/*.s3ddna
**/*.s3dcat
**/*.s3dsrc
**/*.s3dthumb
**/*.whl
**/models-cache/
**/.history/
**/.active-context.json
**/.studio-job-queue.json
**/*.part.mp4
**/*.part.webm
**/publish-pack/
*.onnx
*.onnx.data
*.safetensors
*.tmp
.env
.env.*
!.env.example
.DS_Store
Thumbs.db
`;
  writeFileSync(path.join(starterDir, "_gitignore"), starterGitignore, "utf8");

  const buyerWorkspacePkg = {
    name: `${brand.brandId}-workspace`,
    version: "0.1.0",
    private: true,
    type: "module",
    scripts: {
      dev: "node ./.mehan-studio/bin/mstudio.mjs dev",
      mstudio: "node ./.mehan-studio/bin/mstudio.mjs",
      short: "node ./.mehan-studio/bin/mstudio.mjs",
      upgrade: "node ./.mehan-studio/bin/mstudio.mjs upgrade",
    },
    dependencies: {
      "@mehan-studio/runtime-bundle": "file:./.mehan-studio",
    },
    optionalDependencies: {
      esbuild: "^0.27.4",
      "jolt-physics": "^1.0.0",
      "onnxruntime-web": "^1.21.0",
      playwright: "^1.59.1",
    },
  };
  writeFileSync(
    path.join(starterDir, "package.json"),
    `${JSON.stringify(buyerWorkspacePkg, null, 2)}\n`,
    "utf8",
  );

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
        command: "node",
        args: ["./.mehan-studio/bin/mstudio.mjs", "mcp"],
      },
    },
  };
  writeFileSync(
    path.join(starterDir, "mcp_config.json"),
    `${JSON.stringify(mcpConfig, null, 2)}\n`,
    "utf8",
  );

  const channelBrand = {
    schemaVersion: 1,
    channelName: "My Studio Channel",
    defaultStyleId: brand.defaultStyleId,
    defaultCanvasFormat: brand.defaultCanvasFormat,
    defaultEpisodeLang: "en",
    narratorVoiceId: "phonon-en-default",
  };
  writeFileSync(
    path.join(starterDir, "channel-brand.json"),
    `${JSON.stringify(channelBrand, null, 2)}\n`,
    "utf8",
  );

  let alwaysOnBytes =
    Buffer.byteLength(rootBuyerAgentsMd, "utf8") + Buffer.byteLength(episodesAgentsMd, "utf8");

  for (const rule of manifest.rules) {
    const ruleMd = `---
trigger: model_decision
description: ${rule.description}
---

# ${rule.id}

${rule.body}
`;
    writeFileSync(path.join(starterDir, ".agents", "rules", `${rule.id}.md`), ruleMd, "utf8");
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
    alwaysOnBytes += Buffer.byteLength(
      `name: ${skill.id}\ndescription: ${skill.description}\n`,
      "utf8",
    );
  }

  // 4. Pre-bake the ~60s 6-Scene Gold Master Starter Film (`lakeside-to-horizon`) with real Kokoro-82M human voices + word-map
  await buildFlagshipStarterEpisodes(repoRoot, starterDir);

  const estimatedAlwaysOnTokens = Math.ceil(alwaysOnBytes / 4);
  if (estimatedAlwaysOnTokens >= 1500) {
    throw new Error(
      `Always-on skill/rule budget exceeded 1,500 tokens: measured ~${estimatedAlwaysOnTokens} tokens.`,
    );
  }

  return {
    geminiMirrorPath,
    starterWorkspaceDir: starterDir,
    alwaysOnBytes,
    estimatedAlwaysOnTokens,
  };
}

export function measureStarterWorkspaceIdleTokens(repoRoot: string): {
  alwaysOnBytes: number;
  estimatedAlwaysOnTokens: number;
} {
  const starterDir = path.join(repoRoot, "templates", "starter-workspace");
  const manifest = JSON.parse(
    readFileSync(path.join(repoRoot, "skills-src", "manifest.json"), "utf8"),
  ) as SkillPackManifest;
  let alwaysOnBytes =
    Buffer.byteLength(readFileSync(path.join(starterDir, "AGENTS.md"), "utf8"), "utf8") +
    Buffer.byteLength(readFileSync(path.join(starterDir, "episodes", "AGENTS.md"), "utf8"), "utf8");

  for (const rule of manifest.rules) {
    alwaysOnBytes += Buffer.byteLength(rule.id + rule.description, "utf8") + 32;
  }
  for (const skill of manifest.skills) {
    alwaysOnBytes += Buffer.byteLength(
      `name: ${skill.id}\ndescription: ${skill.description}\n`,
      "utf8",
    );
  }
  return {
    alwaysOnBytes,
    estimatedAlwaysOnTokens: Math.ceil(alwaysOnBytes / 4),
  };
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const out = await buildSkillPack(repoRoot);
  console.log(
    `[build:skills] Synced GEMINI.md, federation.manifest.json & starter-workspace (${out.alwaysOnBytes} idle bytes, ~${out.estimatedAlwaysOnTokens} tokens)`,
  );
}
