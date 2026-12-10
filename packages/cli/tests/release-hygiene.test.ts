import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
import { createMehanStudio } from "create-mehan-studio";
import { afterEach, describe, expect, it } from "vitest";
import { packReleaseBundle } from "../../../scripts/pack-release.ts";
import { listTgzEntries } from "../src/index.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
});

describe("Phase 7 — Source-Free pack:release, create-mehan-studio & Standalone Zero-Diff mstudio upgrade", () => {
  it("packs 0-*.ts / 0-sourcemap release bundles, executes standalone unpacked CLI in os.tmpdir(), and upgrades 1.0.0 -> 1.0.1 over HTTP URL with 0 user diffs", async () => {
    const tmpReleaseDir = mkdtempSync(path.join(os.tmpdir(), "ms-rel-tgz-"));
    const buyerDir = mkdtempSync(path.join(os.tmpdir(), "ms-buyer-ws-"));
    tempDirs.push(tmpReleaseDir, buyerDir);

    // 1. Pack v1.0.0 and v1.0.1 commercial bundles
    const rel100 = packReleaseBundle({
      repoRoot,
      versionOverride: "1.0.0",
      outputDir: tmpReleaseDir,
    });
    const rel101 = packReleaseBundle({
      repoRoot,
      versionOverride: "1.0.1",
      outputDir: tmpReleaseDir,
    });

    expect(existsSync(rel100.bundlePath)).toBe(true);
    expect(existsSync(rel100.sha256Path)).toBe(true);

    // 2. Falsifiable Tarball Inspection: 0 *.ts/*.tsx source files, 0 *.map sourcemaps, 0 src/ folders
    const entries = listTgzEntries(readFileSync(rel100.bundlePath));
    expect(entries.length).toBeGreaterThan(40);
    expect(entries.filter((p) => /\.tsx?$/i.test(p))).toEqual([]);
    expect(entries.filter((p) => /\.map$/i.test(p))).toEqual([]);
    expect(entries.filter((p) => /(^|\/)src\//.test(p))).toEqual([]);
    expect(entries.filter((p) => /session-logs|_vendor-ref|references/i.test(p))).toEqual([]);

    expect(entries).toContain("package.json");
    expect(entries).toContain("bin/mstudio.mjs");
    expect(entries).toContain("bin/browser-harness.js");
    expect(entries).toContain("packages/studio/dist/client/index.html");
    expect(entries).toContain("starter-workspace/_gitignore");
    expect(entries).toContain("starter-workspace/package.json");
    expect(entries).toContain("starter-workspace/episodes/alamehan-sand-locomotive/01-story-brief.json");
    expect(entries).toContain("starter-workspace/episodes/alamehan-sand-locomotive/02-world-kit.json");
    expect(entries).toContain("starter-workspace/episodes/alamehan-sand-locomotive/scene.json");
    expect(entries).toContain("starter-workspace/episodes/alamehan-sand-locomotive/word-map.json");
    expect(entries).toContain("starter-workspace/episodes/alamehan-sand-locomotive/audio/b01.wav");

    // 3. Scaffold buyer workspace via create-mehan-studio from v1.0.0 bundle
    const scaffolded = await createMehanStudio({
      targetDir: buyerDir,
      bundlePath: rel100.bundlePath,
    });
    expect(scaffolded.installedVersion).toBe("1.0.0");
    expect(scaffolded.gitignoreInitialized).toBe(true);
    expect(existsSync(path.join(buyerDir, ".gitignore"))).toBe(true);
    expect(existsSync(path.join(buyerDir, "_gitignore"))).toBe(false);
    expect(existsSync(path.join(buyerDir, "node_modules", ".bin", "mstudio.cmd"))).toBe(true);

    const standaloneBin = path.join(buyerDir, ".mehan-studio", "bin", "mstudio.mjs");
    expect(existsSync(standaloneBin)).toBe(true);
    expect(existsSync(path.join(buyerDir, ".mehan-studio", "bin", "browser-harness.js"))).toBe(true);
    expect(existsSync(path.join(buyerDir, ".mehan-studio", "package.json"))).toBe(true);
    const buyerPkgJson = JSON.parse(readFileSync(path.join(buyerDir, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(buyerPkgJson.dependencies?.["@mehan-studio/runtime-bundle"]).toBe(
      "file:./.mehan-studio",
    );

    // 4. Execute unpacked standalone CLI in os.tmpdir() with ZERO npm install (`catalog` + `lint`)
    const catalogJson = JSON.parse(
      execFileSync(process.execPath, [standaloneBin, "catalog", "--query", "jar"], {
        cwd: buyerDir,
        encoding: "utf8",
      }),
    ) as { props: Array<{ id: string }> };
    expect(catalogJson.props.some((p) => p.id === "aqua-regia-jar")).toBe(true);

    const lintJson = JSON.parse(
      execFileSync(process.execPath, [standaloneBin, "lint", "alamehan-sand-locomotive"], {
        cwd: buyerDir,
        encoding: "utf8",
      }),
    ) as { ok: boolean };
    expect(lintJson.ok).toBe(true);

    // 5. Initialize Git in buyer workspace & populate user episodes, custom-library, and channel-brand.json
    execFileSync("git", ["init"], { cwd: buyerDir });
    execFileSync("git", ["config", "user.email", "creator@example.com"], { cwd: buyerDir });
    execFileSync("git", ["config", "user.name", "Creator"], { cwd: buyerDir });

    writeFileSync(
      path.join(buyerDir, "channel-brand.json"),
      `${JSON.stringify(
        {
          schemaVersion: 1,
          channelName: "Creator Science Shorts",
          defaultStyleId: "ink-storybook",
          defaultCanvasFormat: "9:16",
          defaultEpisodeLang: "en",
          narratorVoiceId: "phonon-en-default",
          watermarkHandle: "@creatorlab",
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    mkdirSync(path.join(buyerDir, "custom-library", "props"), { recursive: true });
    writeFileSync(
      path.join(buyerDir, "custom-library", "props", "golden-medal.ts"),
      `import { defineProp } from "@mehan-studio/sdk-sandbox";\nimport * as THREE from "three";\nexport default defineProp({ id: "golden-medal", build(ctx) { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 24), ctx.material("metal"))); return g; } });\n`,
      "utf8",
    );

    mkdirSync(path.join(buyerDir, "episodes", "my-second-film"), { recursive: true });
    writeFileSync(
      path.join(buyerDir, "episodes", "my-second-film", "scene.json"),
      readFileSync(path.join(buyerDir, "episodes", "alamehan-sand-locomotive", "scene.json"), "utf8"),
      "utf8",
    );

    execFileSync("git", ["add", "-A"], { cwd: buyerDir });
    execFileSync("git", ["commit", "-m", "chore: baseline creator workspace"], { cwd: buyerDir });

    // 6. Serve v1.0.1 bundle over local HTTP URL & run standalone `mstudio.mjs upgrade --bundle <http-url>`
    const v101Bytes = readFileSync(rel101.bundlePath);
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/gzip" });
      res.end(v101Bytes);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as AddressInfo).port;

    try {
      const { stdout } = await execFileAsync(
        process.execPath,
        [
          standaloneBin,
          "upgrade",
          "--bundle",
          `http://127.0.0.1:${port}/mehan-studio-bundle-v1.0.1.tgz`,
        ],
        { cwd: buyerDir, encoding: "utf8" },
      );
      const upOut = JSON.parse(stdout) as { upgradedVersion: string };
      expect(upOut.upgradedVersion).toBe("1.0.1");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    const metaAfter = JSON.parse(
      readFileSync(path.join(buyerDir, ".mehan-studio", "bundle-meta.json"), "utf8"),
    ) as { version: string };
    expect(metaAfter.version).toBe("1.0.1");
    expect(existsSync(path.join(buyerDir, ".mehan-studio", "bin", "browser-harness.js"))).toBe(true);
    expect(existsSync(path.join(buyerDir, "node_modules", ".bin", "mstudio.cmd"))).toBe(true);

    // 7. Falsifiable Zero-Diff Proof on episodes/<slug>, custom-library, and channel-brand.json
    const userDiff = execFileSync(
      "git",
      [
        "diff",
        "--",
        "episodes/alamehan-sand-locomotive",
        "episodes/my-second-film",
        "custom-library",
        "channel-brand.json",
      ],
      { cwd: buyerDir, encoding: "utf8" },
    );
    expect(userDiff.trim()).toBe("");
  }, 90_000);
});
