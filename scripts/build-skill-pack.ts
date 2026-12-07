import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignEpisodeBeats,
  encodeWavStereo16,
  runMathSafeZoneLinter,
  runRetentionGate,
  synthesizeDeterministicDraftSpeech,
} from "../packages/pipeline/dist/index.js";
import { SceneDocumentV1Schema } from "../packages/schema/dist/index.js";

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

function buildStarterNobelJarEpisode(starterDir: string): void {
  const epDir = path.join(starterDir, "episodes", "starter-nobel-jar");
  const audioDir = path.join(epDir, "audio");
  mkdirSync(audioDir, { recursive: true });

  const scriptMd = `# The Nobel Medals Hidden in Acid (1940)

- **Genre:** \`factual\` · **Format:** \`9:16\` · **Style:** \`cinema-3d\`
- **Beat b01 (\`actor:hevesy\`):** In \`[[1940|nineteen forty]]\` de Hevesy hid two golden Nobel medals inside \`[[HCl : HNO3|hydrochloric and nitric acid]]\`.
- **Beat b02 (\`narrator\`):** After the war he precipitated the pure gold back out and recast both medals.
`;
  writeFileSync(path.join(epDir, "script.md"), scriptMd, "utf8");

  const scene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "starter-nobel-jar",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "cinema-3d",
    seed: 1940,
    introTransition: "clay_drop",
    loopBridge: "whip_pan",
    sources: [
      {
        claim:
          "George de Hevesy dissolved Max von Laue and James Franck's Nobel medals in aqua regia in 1940.",
        title: "Nobel Prize Official Archive",
        urlOrCitation:
          "https://www.nobelprize.org/prizes/uncategorized/the-nobel-medals-and-the-nazi-occupation/",
      },
      {
        claim: "Gold precipitated back out after WWII and the medals were recast in 1952.",
        title: "Royal Society of Chemistry — Aqua Regia",
        urlOrCitation: "https://www.rsc.org/",
      },
    ],
    environment: {
      builder: "interior_room",
      lightMood: "tense_lab",
      timeOfDay01: 0.35,
    },
    cast: [
      {
        id: "hevesy",
        costumeId: "lab-coat-1940",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.75, z: -0.2, yawDeg: 18 },
      },
    ],
    props: [
      {
        id: "bench",
        source: { type: "catalog", assetId: "wooden-workbench" },
        placement: { mode: "ground", x: 0.65, z: -1.1, yawDeg: -14 },
      },
      {
        id: "jar",
        source: { type: "catalog", assetId: "aqua-regia-jar" },
        placement: { mode: "surface", targetId: "bench", align: "center" },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:hevesy",
        rawScript:
          "In [[1940|nineteen forty]] de Hevesy hid two golden Nobel medals inside [[HCl : HNO3|hydrochloric and nitric acid]].",
        recordedAudioPath: "audio/b01.wav",
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "hevesy",
            clip: "anxious_glance",
            lookAtId: "jar",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 8 },
            actorId: "hevesy",
            clip: "hold_inspect",
            lookAtId: "jar",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 6 }, sfxId: "acid-fizz", gainDb: -2 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "After the war he precipitated the pure gold back out and recast both medals.",
        recordedAudioPath: "audio/b02.wav",
        silenceDropBeforeWordIndex: 7,
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 4 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b01", wordIndex: 9 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "hevesy" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "hevesy" },
      },
      {
        id: "cam-05",
        at: { kind: "word", beatId: "b02", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy" },
      },
    ],
    music: {
      stemPackId: "acoustic-tension-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 7 },
    },
  });

  const beatAudios = new Map(
    scene.beats.map((b, idx) => {
      const stereo = synthesizeDeterministicDraftSpeech({
        rawScript: b.rawScript,
        voicePitchHz: idx === 0 ? 138 : 152,
        sampleRate: 24000,
      });
      writeFileSync(path.join(audioDir, `${b.id}.wav`), encodeWavStereo16(stereo));
      return [b.id, stereo] as const;
    }),
  );

  const aligned = alignEpisodeBeats({ scene, beatAudios });

  // Build-time zero-token verification so starter-nobel-jar is guaranteed 100% lint-clean
  const spatial = runMathSafeZoneLinter(scene, aligned.wordMap);
  const retention = runRetentionGate(scene, aligned.wordMap);
  if (!spatial.ok || !retention.ok) {
    const errs = [
      ...spatial.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
      ...retention.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
    ];
    throw new Error(`Starter episode starter-nobel-jar failed build-time lint: ${errs.join("; ")}`);
  }

  writeFileSync(path.join(epDir, "scene.json"), `${JSON.stringify(scene, null, 2)}\n`, "utf8");
  writeFileSync(
    path.join(epDir, "word-map.json"),
    `${JSON.stringify(aligned.wordMap, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(path.join(epDir, "word-digest.txt"), aligned.wordDigestText, "utf8");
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
    launchStylePacks: ["cinema-3d", "ink-storybook", "pixel-diorama", "whitebox-lab"],
  };

  writeFileSync(
    path.join(repoRoot, "federation.manifest.json"),
    `${JSON.stringify(federationDoc, null, 2)}\n`,
    "utf8",
  );
}

export function buildSkillPack(repoRoot: string): {
  geminiMirrorPath: string;
  starterWorkspaceDir: string;
  alwaysOnBytes: number;
  estimatedAlwaysOnTokens: number;
} {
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

  // 4. Pre-bake interactive 60fps Starter Episode (`starter-nobel-jar`) with audio + word-map
  buildStarterNobelJarEpisode(starterDir);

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
  const out = buildSkillPack(repoRoot);
  console.log(
    `[build:skills] Synced GEMINI.md, federation.manifest.json & starter-workspace (${out.alwaysOnBytes} idle bytes, ~${out.estimatedAlwaysOnTokens} tokens)`,
  );
}
