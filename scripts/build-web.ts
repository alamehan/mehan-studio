import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const studioRoot = path.join(repoRoot, "packages", "studio");
const outDir = path.join(repoRoot, "dist-web");

rmSync(outDir, { recursive: true, force: true });

// Build self-contained relative-URL static SPA (`base: ./`) for GitHub Pages (`alamehan.github.io/mehan-studio/`)
const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
execFileSync(
  pnpmCmd,
  [
    "--filter",
    "@mehan-studio/studio",
    "exec",
    "vite",
    "build",
    "--base=./",
    // Relative to the studio package: Windows runs this through a shell that does not quote
    // arguments, so an absolute path with a space (a user folder like "Jane Doe") would split in two.
    `--outDir=${path.relative(studioRoot, outDir).split(path.sep).join("/")}`,
    "--emptyOutDir",
  ],
  {
    cwd: studioRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
  },
);

// Copy StylePack `.webp` preview cards to `dist-web/previews/` for static mode
const previewsSrc = path.join(repoRoot, "packages", "styles", "previews");
const previewsDst = path.join(outDir, "previews");
mkdirSync(previewsDst, { recursive: true });
if (existsSync(previewsSrc)) {
  for (const name of readdirSync(previewsSrc)) {
    if (name.endsWith(".webp")) {
      cpSync(path.join(previewsSrc, name), path.join(previewsDst, name));
    }
  }
}

// Copy pre-baked human showcase `.wav` voices & aligned `word-map.json` to `dist-web/showcase-audio/` for static GitHub Pages mode
const showcaseAudioSrc = path.join(repoRoot, "packages", "assets-core", "showcase-audio");
const showcaseAudioDst = path.join(outDir, "showcase-audio");
if (existsSync(showcaseAudioSrc)) {
  cpSync(showcaseAudioSrc, showcaseAudioDst, { recursive: true });
}

// Copy cleanroom `.glb` 3D catalog prop assets to `dist-web/glb/` for external/static inspection
const glbSrc = path.join(repoRoot, "packages", "assets-core", "glb");
const glbDst = path.join(outDir, "glb");
if (existsSync(glbSrc)) {
  cpSync(glbSrc, glbDst, { recursive: true });
}

// Prevent GitHub Pages Jekyll from ignoring underscore/dot assets
writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");

console.log(`[build:web] PASS -> ${outDir} (100% static GitHub Pages bundle ready)`);
