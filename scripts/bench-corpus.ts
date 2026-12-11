/**
 * Corpus bench: produce every benchmark film from its idea through the Pipeline, then gate it.
 *
 * Each film takes the Director's Desk path, not a shortcut:
 *   1. A real Studio server is started on a fresh workspace.
 *   2. The AI's plan (benchmarks/film-intents-v1.json, or the flagship's story brief) is posted to
 *      `/__studio/api/intent/apply` with the idea, frame and length, exactly as the Desk's
 *      "Build film" does (CSRF token and Origin included).
 *   3. Gates: lint (0 errors), Film QA (no defects; reference band reported), 6-Cues score
 *      (>= 10/12, no blank or frozen frames), and the MP4 probe of the render.
 *   4. A contact sheet per film for the side-by-side review.
 *
 * usage:
 *   node scripts/bench-corpus.ts [--quality final|draft] [--fps 30] [--workspace <dir>]
 *                                [--out <dir>] [--only id@16:9,flagship@9:16,...]
 * Exit code 1 if any film fails a gate. Writes corpus-report.json and corpus-report.md to --out.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeFilmQualityFiles,
  renderEpisodeContactSheet,
  renderEpisodeToPublishPack,
  runInitCommand,
  runLintCommand,
  runScoreCommand,
} from "@mehan-studio/cli";
import { startStudioServer } from "@mehan-studio/studio";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ASPECTS = ["16:9", "9:16"] as const;
type Aspect = (typeof ASPECTS)[number];

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const quality = (flag("--quality") ?? "final") as "final" | "draft";
const fps = Number(flag("--fps") ?? 30);
const workspace = path.resolve(flag("--workspace") ?? mkdtempSync(path.join(os.tmpdir(), "ms-corpus-")));
const outDir = path.resolve(flag("--out") ?? path.join(workspace, "corpus-report"));
const only = flag("--only")?.split(",").map((s) => s.trim()).filter(Boolean);

interface Job {
  id: string;
  aspect: Aspect;
  idea: string;
  lang: "en" | "id";
  reply: unknown;
}

const corpus = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-corpus-v1.json"), "utf8")) as {
  briefs: Array<{ id: string; ideaEn: string }>;
};
const intents = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<
  string,
  { lang?: "en" | "id" } & Record<string, unknown>
>;
const flagshipBrief = JSON.parse(
  readFileSync(path.join(repoRoot, "templates", "starter-workspace", "episodes", "alamehan-sand-locomotive", "01-story-brief.json"), "utf8"),
) as { title: string; hook: string; episodeLang: "en" | "id" };

const jobs: Job[] = [];
for (const aspect of ASPECTS) {
  jobs.push({ id: "flagship", aspect, idea: flagshipBrief.hook, lang: flagshipBrief.episodeLang, reply: { ...flagshipBrief, canvasFormat: aspect } });
  for (const brief of corpus.briefs) {
    const reply = intents[brief.id];
    if (!reply) throw new Error(`No AI plan for corpus brief '${brief.id}' in film-intents-v1.json.`);
    jobs.push({ id: brief.id, aspect, idea: brief.ideaEn, lang: reply.lang ?? "en", reply: { ...reply, aspect } });
  }
}
const selected = only ? jobs.filter((j) => only.includes(`${j.id}@${j.aspect}`)) : jobs;
if (selected.length === 0) throw new Error(`--only matched no film. Known: ${jobs.map((j) => `${j.id}@${j.aspect}`).join(", ")}`);

interface Row {
  film: string;
  slug: string;
  built: boolean;
  intakeSource?: string;
  intakeFixes?: number;
  lintOk?: boolean;
  lintErrors?: string[];
  qaOk?: boolean;
  qaDefects?: string[];
  outsideBand?: string[];
  motion?: number;
  flat?: number;
  crush?: number;
  shots?: number;
  medianShotSec?: number;
  score12?: number;
  scoreProblems?: string[];
  blankFrames?: number;
  frozenRuns?: number;
  probeOk?: boolean;
  durationSec?: number;
  renderSec?: number;
  sheet?: string;
  error?: string;
  pass: boolean;
}

async function applyThroughDesk(url: string, job: Job, slug: string) {
  const html = await (await fetch(url)).text();
  const token = /<meta\s+name="ms-csrf"\s+content="([0-9a-f]{64})"/i.exec(html)?.[1];
  if (!token) throw new Error("The Studio page carries no CSRF token.");
  const res = await fetch(`${url}/__studio/api/intent/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Studio-Token": token, Origin: new URL(url).origin },
    body: JSON.stringify({ reply: JSON.stringify(job.reply), idea: job.idea, lang: job.lang, aspect: job.aspect, slug }),
  });
  const body = (await res.json()) as {
    ok: boolean;
    slug?: string;
    error?: string;
    intake?: { source: string; fixes: unknown[]; errors: unknown[] };
  };
  if (!res.ok || !body.ok || !body.slug) {
    throw new Error(`Build failed: ${body.error ?? JSON.stringify(body.intake?.errors ?? body).slice(0, 400)}`);
  }
  return body;
}

mkdirSync(outDir, { recursive: true });
if (!existsSync(path.join(workspace, "channel-brand.json"))) runInitCommand(workspace);
console.log(`[bench:corpus] ${selected.length} film(s), ${quality} @ ${fps} fps, workspace ${workspace}`);

const rows: Row[] = [];
const server = await startStudioServer({ workspaceDir: workspace, port: 0 });
try {
  for (const job of selected) {
    const film = `${job.id}@${job.aspect}`;
    const slug = `bench-${job.id}-${job.aspect.replace(":", "x")}`;
    const row: Row = { film, slug, built: false, pass: false };
    rows.push(row);
    const t0 = Date.now();
    try {
      const applied = await applyThroughDesk(server.url, job, slug);
      row.built = true;
      row.slug = applied.slug!;
      row.intakeSource = applied.intake?.source;
      row.intakeFixes = applied.intake?.fixes.length ?? 0;

      const lint = runLintCommand(workspace, row.slug);
      row.lintOk = lint.ok;
      row.lintErrors = [
        ...lint.spatial.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code}: ${d.message}`),
        ...lint.retention.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code}: ${d.message}`),
      ];

      const render = await renderEpisodeToPublishPack({
        workspaceDir: workspace,
        episodeSlug: row.slug,
        fps,
        quality: quality === "final" ? "ultra" : "draft",
      });
      row.probeOk = render.probe.ok;
      if (!render.probe.ok) row.qaDefects = render.probe.failedChecks.map((c) => `MP4_PROBE: ${c}`);
      row.durationSec = render.probe.videoDurationSec;
      row.renderSec = Math.round((Date.now() - t0) / 1000);

      const [qa] = await analyzeFilmQualityFiles([render.mp4Path]);
      const m = qa!.report.metrics;
      row.qaOk = qa!.report.ok;
      row.qaDefects = [...(row.qaDefects ?? []), ...qa!.report.issues.filter((i) => i.severity === "fail").map((i) => `${i.code}: ${i.message}`)];
      row.outsideBand = qa!.report.issues
        .filter((i) => i.code === "OUTSIDE_REFERENCE")
        .map((i) => i.message.replace(/^Outside the reference-corpus-v1 band: /, ""));
      Object.assign(row, {
        motion: m.medianMotion,
        flat: m.medianFlatFraction,
        crush: m.crushP95Pct,
        shots: m.shotCount,
        medianShotSec: m.medianShotSec,
      });

      const score = await runScoreCommand(workspace, row.slug, 5);
      row.score12 = score.cues.total12;
      row.scoreProblems = [...score.hardFailures, ...score.problems];
      row.blankFrames = score.blankFrames.length;
      row.frozenRuns = score.frozenRuns.length;

      const sheet = await renderEpisodeContactSheet({ workspaceDir: workspace, episodeSlug: row.slug });
      row.sheet = path.join(outDir, `${row.slug}-sheet.png`);
      copyFileSync(sheet.sheetPath, row.sheet);

      row.pass =
        row.lintOk === true &&
        row.qaOk === true &&
        row.probeOk === true &&
        (row.score12 ?? 0) >= 10 &&
        row.blankFrames === 0 &&
        row.frozenRuns === 0;
    } catch (err) {
      row.error = err instanceof Error ? err.message : String(err);
    }
    const f = (v: number | undefined, d = 1) => (v === undefined ? "-" : v.toFixed(d));
    console.log(
      `${row.pass ? "PASS" : "FAIL"} ${film.padEnd(22)} lint=${row.lintOk ?? "-"} qa=${row.qaOk ?? "-"} score=${row.score12 ?? "-"}/12 ` +
        `motion=${f(row.motion)} flat=${f(row.flat, 2)} crush=${f(row.crush)} shots=${row.shots ?? "-"} ${row.renderSec ?? "-"}s` +
        (row.error ? `\n     error: ${row.error}` : "") +
        (row.lintErrors?.length ? `\n     lint: ${row.lintErrors.join(" | ").slice(0, 300)}` : "") +
        (row.qaDefects?.length ? `\n     defects: ${row.qaDefects.join(" | ").slice(0, 300)}` : "") +
        (row.outsideBand?.length ? `\n     band: ${row.outsideBand.join(" ").slice(0, 300)}` : ""),
    );
    writeFileSync(path.join(outDir, "corpus-report.json"), JSON.stringify({ quality, fps, rows }, null, 1));
  }
} finally {
  await server.close();
}

const inBand = (v: number | undefined, lo: number, hi: number) => v !== undefined && v >= lo && v <= hi;
const summary = {
  films: rows.length,
  pass: rows.filter((r) => r.pass).length,
  motionInBand: rows.filter((r) => inBand(r.motion, 7, 18)).length,
  flatInBand: rows.filter((r) => inBand(r.flat, 0.08, 0.5)).length,
  crushOk: rows.filter((r) => inBand(r.crush, 0, 5)).length,
};
writeFileSync(path.join(outDir, "corpus-report.json"), JSON.stringify({ quality, fps, summary, rows }, null, 1));
const md = [
  `# Corpus bench (${quality}, ${fps} fps)`,
  "",
  `Pass ${summary.pass}/${summary.films} · motion in band ${summary.motionInBand} · flat fill in band ${summary.flatInBand} · crush ≤ 5% ${summary.crushOk}`,
  "",
  "| Film | Pass | Lint | Film QA | Score /12 | Motion | Flat fill | Crush % | Shots |",
  "|---|---|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.film} | ${r.pass ? "yes" : "**no**"} | ${r.lintOk ?? "-"} | ${r.qaOk ?? "-"} | ${r.score12 ?? "-"} | ${r.motion?.toFixed(1) ?? "-"} | ${r.flat?.toFixed(2) ?? "-"} | ${r.crush?.toFixed(1) ?? "-"} | ${r.shots ?? "-"} |`,
  ),
].join("\n");
writeFileSync(path.join(outDir, "corpus-report.md"), `${md}\n`);
console.log(`\n${md}\n\n[bench:corpus] report: ${outDir}`);
process.exit(summary.pass === summary.films ? 0 : 1);
