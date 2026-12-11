/**
 * Download-size baseline for the static web app (MASTER-PLAN §10, "initial ≤ 1 MB gz").
 * Initial = index.html plus every script, modulepreload and stylesheet it links; the rest of
 * dist-web/ is listed by folder. Run `pnpm build:web` first. `--json` prints machine output.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist-web");

const gz = (file: string) => gzipSync(readFileSync(file), { level: 9 }).byteLength;
const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;

export interface WebSizeReport {
  initialFiles: { file: string; gzBytes: number }[];
  initialGzBytes: number;
  folders: Record<string, { files: number; bytes: number; gzBytes: number }>;
}

export function measureWeb(distDir = dist): WebSizeReport {
  const indexPath = path.join(distDir, "index.html");
  if (!existsSync(indexPath)) throw new Error("dist-web/ is missing: run `pnpm build:web` first.");
  const html = readFileSync(indexPath, "utf8");
  const linked = [...html.matchAll(/(?:src|href)="\.\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]!);
  const initialFiles = [{ file: "index.html", gzBytes: gz(indexPath) }, ...linked.map((f) => ({ file: f, gzBytes: gz(path.join(distDir, f)) }))];
  const folders: WebSizeReport["folders"] = {};
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full);
        continue;
      }
      const top = path.relative(distDir, full).split(path.sep)[0]!;
      const key = top.includes(".") ? "(root)" : top;
      const f = (folders[key] ??= { files: 0, bytes: 0, gzBytes: 0 });
      f.files += 1;
      f.bytes += statSync(full).size;
      f.gzBytes += gz(full);
    }
  };
  walk(distDir);
  return { initialFiles, initialGzBytes: initialFiles.reduce((s, f) => s + f.gzBytes, 0), folders };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = measureWeb();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`[measure:web] initial download ${kb(report.initialGzBytes)} gz (${report.initialFiles.length} files)`);
    for (const f of [...report.initialFiles].sort((a, b) => b.gzBytes - a.gzBytes)) console.log(`  ${kb(f.gzBytes).padStart(8)}  ${f.file}`);
    for (const [name, f] of Object.entries(report.folders)) console.log(`[measure:web] ${name}: ${f.files} files, ${kb(f.bytes)} (${kb(f.gzBytes)} gz)`);
  }
}
