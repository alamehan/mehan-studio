/**
 * Performance probe (F2): CPU profile of Studio playback and of the first seconds of a Final
 * export on the static site, with frame times. Runs only with `PERF=1` (not part of CI):
 *   pnpm build:web && PERF=1 npx playwright test tests/e2e/perf-probe.spec.ts --project=desktop-chromium
 * Writes `test-results/perf-probe-<project>.json` (top functions by self time, frame stats).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { repoRoot, serveDistWeb } from "./support/staticSite.js";

test.skip(!process.env.PERF, "set PERF=1 to run the performance probe");
// PERF_CHANNEL=chrome measures in installed Google Chrome (hardware video encoders).
if (process.env.PERF_CHANNEL) test.use({ channel: process.env.PERF_CHANNEL });

const INTENTS = JSON.parse(readFileSync(path.join(repoRoot, "benchmarks", "film-intents-v1.json"), "utf8")).intents as Record<
  string,
  Record<string, unknown> & { title: string }
>;

let site: Awaited<ReturnType<typeof serveDistWeb>>;
test.beforeAll(async () => {
  site = await serveDistWeb();
});
test.afterAll(async () => {
  await site?.close();
});

interface ProfileNode {
  id: number;
  children?: number[];
  callFrame: { functionName: string; url: string; lineNumber: number };
  hitCount?: number;
}

async function profile(cdp: CDPSession, ms: number, during?: () => Promise<void>) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  const started = Date.now();
  await during?.();
  const left = ms - (Date.now() - started);
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  const { profile: p } = (await cdp.send("Profiler.stop")) as { profile: { nodes: ProfileNode[]; startTime: number; endTime: number; samples: number[]; timeDeltas: number[] } };
  const totalMs = (p.endTime - p.startTime) / 1000;
  const perSample = totalMs / Math.max(1, p.samples.length);
  const self = new Map<string, number>();
  for (const n of p.nodes) {
    const f = n.callFrame;
    const file = f.url ? f.url.split("/").pop() : "";
    const key = `${f.functionName || "(anonymous)"} ${file}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (n.hitCount ?? 0) * perSample);
  }
  const top = [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([fn, t]) => ({ fn, ms: Math.round(t), pct: +((t / totalMs) * 100).toFixed(1) }));
  // The longest stretch without an idle sample, and which stacks filled it.
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const idleIds = new Set(p.nodes.filter((n) => n.callFrame.functionName === "(idle)").map((n) => n.id));
  let best = { start: 0, end: 0, ms: 0 };
  let runStart = 0;
  let runMs = 0;
  for (let i = 0; i < p.samples.length; i += 1) {
    const dt = (p.timeDeltas[i] ?? 0) / 1000;
    if (idleIds.has(p.samples[i]!)) {
      runMs = 0;
      runStart = i + 1;
    } else {
      runMs += dt;
      if (runMs > best.ms) best = { start: runStart, end: i, ms: runMs };
    }
  }
  const stacks = new Map<string, number>();
  for (let i = best.start; i <= best.end; i += 1) {
    const chain: string[] = [];
    for (let id: number | undefined = p.samples[i]; id !== undefined; id = parent.get(id)) {
      const f = byId.get(id)!.callFrame;
      if (f.functionName && f.functionName !== "(root)") chain.push(`${f.functionName}@${f.url.split("/").pop()}:${f.lineNumber + 1}`);
    }
    const key = chain.reverse().slice(0, 9).join(" > ");
    stacks.set(key, (stacks.get(key) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  }
  const longest = { ms: Math.round(best.ms), stacks: [...stacks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${Math.round(v)}ms ${k}`) };
  return { totalMs: Math.round(totalMs), top, longest };
}

function frameStats(page: Page, ms: number) {
  return page.evaluate(
    (duration) =>
      new Promise<{ fps: number; p50: number; p95: number; max: number; long: number; spikesAt: string[] }>((resolve) => {
        const deltas: number[] = [];
        const spikesAt: string[] = [];
        let last = performance.now();
        const start = last;
        const tick = (t: number) => {
          deltas.push(t - last);
          if (t - last > 60) spikesAt.push(`${Math.round(last - start)}+${Math.round(t - last)}`);
          last = t;
          if (t - start < duration) requestAnimationFrame(tick);
          else {
            const s = [...deltas].sort((a, b) => a - b);
            const q = (x: number) => +s[Math.min(s.length - 1, Math.floor(x * s.length))]!.toFixed(1);
            resolve({ fps: Math.round((deltas.length * 1000) / (t - start)), p50: q(0.5), p95: q(0.95), max: q(1), long: deltas.filter((d) => d > 33).length, spikesAt });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

test("perf probe: playback and export hot paths", async ({ page }, info) => {
  test.setTimeout(1_200_000);
  const out: Record<string, unknown> = { project: info.project.name };
  const cdp = await page.context().newCDPSession(page);

  await page.goto(`${site.url}${site.url.includes("?") ? "&" : "?"}perf=1`);
  await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("home-new-film").click();
  await expect(page.getByTestId("directors-desk")).toBeVisible();
  const intent = { ...INTENTS[process.env.PERF_INTENT ?? "kitchen-day"]!, ...(process.env.PERF_DURATION ? { duration: process.env.PERF_DURATION } : {}), aspect: info.project.name.startsWith("mobile") ? "9:16" : "16:9" };
  await page.getByTestId("itf-idea").fill(intent.title);
  await page.getByTestId("itf-reply").fill(`\`\`\`json\n${JSON.stringify(intent)}\n\`\`\``);
  await page.getByTestId("itf-build").click();
  await expect(page.getByTestId("desk-film-line")).toContainText(intent.title, { timeout: 120_000 });
  await expect(page.getByTestId("pipeline-render-stills-btn")).toBeEnabled({ timeout: 180_000 });

  // Playback.
  await page.getByTestId("tab-studio").click();
  await expect(page.getByTestId("panel-studio")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  out.idleFrames = await frameStats(page, 2000);
  // Where a frame's time goes: draw calls and the CPU cost of one renderAt.
  out.stage = await page.evaluate(() => {
    type Rt = { renderer: { info: { render: Record<string, number>; memory: Record<string, number> }; shadowMap: { enabled: boolean } }; renderAt(t: number): void; scene3d: { traverse(f: (o: { isMesh?: boolean; isLight?: boolean; castShadow?: boolean; visible?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean }) => void): void } };
    const rt = (window as unknown as { __mehanStage?: Rt }).__mehanStage;
    if (!rt) return null;
    const times: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const t0 = performance.now();
      rt.renderAt(1 + i / 30);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    let meshes = 0, shadowLights = 0, skinned = 0, instanced = 0;
    rt.scene3d.traverse((o) => {
      if (o.isMesh) meshes += 1;
      if (o.isSkinnedMesh) skinned += 1;
      if (o.isInstancedMesh) instanced += 1;
      if (o.isLight && o.castShadow) shadowLights += 1;
    });
    // Split: matrices alone, frame without shadow maps, draw calls over a whole frame.
    const r = rt as unknown as { renderer: { info: { autoReset: boolean; reset(): void; render: { calls: number; triangles: number } }; shadowMap: { enabled: boolean; autoUpdate: boolean } }; scene3d: { updateMatrixWorld(): void } };
    const median = (f: () => void) => {
      const ts: number[] = [];
      for (let i = 0; i < 20; i += 1) { const t0 = performance.now(); f(); ts.push(performance.now() - t0); }
      return +ts.sort((a, b) => a - b)[10]!.toFixed(2);
    };
    const matrixMs = median(() => r.scene3d.updateMatrixWorld());
    r.renderer.info.autoReset = false;
    r.renderer.info.reset();
    rt.renderAt(1.5);
    const frameCalls = r.renderer.info.render.calls;
    const frameTris = r.renderer.info.render.triangles;
    r.renderer.info.autoReset = true;
    r.renderer.shadowMap.autoUpdate = false;
    const noShadowMs = median(() => rt.renderAt(1.5));
    r.renderer.shadowMap.autoUpdate = true;
    let actGroups = 0;
    (rt as unknown as { actStages: Map<string, unknown> }).actStages?.forEach(() => { actGroups += 1; });
    // Mesh census per part of the visible act: how much a static batch could merge.
    type O = { name: string; type: string; visible: boolean; isMesh?: boolean; isInstancedMesh?: boolean; children: O[]; material?: { uuid: string; type: string; transparent: boolean } | unknown[]; geometry?: { index: unknown; attributes: Record<string, unknown> }; traverse(f: (o: O) => void): void };
    const census: Record<string, { meshes: number; plain: number; mats: number; sigs: number }> = {};
    const top = (rt as unknown as { scene3d: O }).scene3d.children.filter((c) => c.visible);
    const parts = top.flatMap((c) => (c.name.startsWith("scene-act-") ? c.children : c.children.length > 0 && c.children.length < 12 ? c.children : [c]));
    for (const part of parts) {
      let meshes = 0, plain = 0;
      const mats = new Set<string>();
      const sigs = new Set<string>();
      part.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        meshes += 1;
        const m = o.material as { uuid: string; type: string; transparent: boolean; color?: { getHexString(): string }; map?: { uuid: string } | null };
        if (o.isInstancedMesh || Array.isArray(o.material) || m.transparent) return;
        plain += 1;
        mats.add(m.uuid);
        sigs.add(`${m.type}|${m.color?.getHexString() ?? ""}|${m.map?.uuid ?? ""}`);
      });
      const key = `${part.name || part.type}`.slice(0, 40);
      const prev = census[key] ?? { meshes: 0, plain: 0, mats: 0, sigs: 0 };
      census[key] = { meshes: prev.meshes + meshes, plain: prev.plain + plain, mats: prev.mats + mats.size, sigs: prev.sigs + sigs.size };
    }
    const filmSec = (rt as unknown as { activeLoad?: { wordMap: { totalDurationSec: number } } }).activeLoad?.wordMap.totalDurationSec ?? 0;
    return { filmSec, census, matrixMs, frameCalls, frameTris, noShadowMs, actGroups, renderAtMsP50: +times[15]!.toFixed(2), renderAtMsMax: +times[29]!.toFixed(2), ...rt.renderer.info.render, ...rt.renderer.info.memory, meshes, skinned, instanced, shadowLights };
  });
  const browser = page.context().browser()!;
  if (process.env.PERF_TRACE) {
    await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8", "blink", "gpu", "toplevel"] });
  }
  await page.getByTestId("play-pause-btn").click();
  // Frames first, then a profile: starting the CPU profiler itself stalls the page for ~0.4 s.
  const playFrames = await frameStats(page, 5000);
  const playProfile = process.env.PERF_TRACE ? null : await profile(cdp, 3000);
  if (process.env.PERF_TRACE) {
    const events = (JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: Array<{ name: string; dur?: number; ph: string; tid: number; pid: number; ts: number; args?: unknown }> }).traceEvents;
    const long = events.filter((e) => e.ph === "X" && (e.dur ?? 0) > 100_000);
    let t0 = Number.POSITIVE_INFINITY;
    for (const e of events) if (e.ts > 0 && e.ts < t0) t0 = e.ts;
    // The long events and everything nested inside the longest main-thread one.
    const worst = long.sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0))[0];
    out.trace = {
      long: long.slice(0, 12).map((e) => `${Math.round((e.dur ?? 0) / 1000)}ms @${Math.round((e.ts - t0) / 1000)} ${e.name} tid${e.tid} ${JSON.stringify(e.args ?? {}).slice(0, 140)}`),
      inside: worst
        ? events
            .filter((e) => e.ph === "X" && e.tid === worst.tid && e.ts >= worst.ts && e.ts + (e.dur ?? 0) <= worst.ts + (worst.dur ?? 0) && (e.dur ?? 0) > 5_000 && e !== worst)
            .sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0))
            .slice(0, 25)
            .map((e) => `${Math.round((e.dur ?? 0) / 1000)}ms ${e.name} ${JSON.stringify(e.args ?? {}).slice(0, 200)}`)
        : [],
    };
  }
  out.playFrames = playFrames;
  out.playProfile = playProfile;
  await page.getByTestId("play-pause-btn").click();

  // Edit -> visible, end to end: move a prop through the store (as a gizmo drag does) and time
  // until the stage has drawn the new scene.
  out.editToVisibleMs = await page.evaluate(async () => {
    type Store = { getState(): { scene: Record<string, unknown> | null; patchScene(ops: Array<{ path: string; value: unknown }>, o?: { unlock?: boolean }): Promise<boolean> } };
    const w = window as unknown as { __mehanStore?: Store; __mehanStage?: { renderAt(t: number): void } };
    const store = w.__mehanStore;
    const stage = w.__mehanStage;
    if (!store || !stage) return null;
    // A ground prop moves along x (what dragging it on the floor does).
    type P = { placement?: { mode?: string; x?: number } };
    const scene = store.getState().scene as { props?: P[]; scenes?: Array<{ props?: P[] }> };
    let path = "";
    let x0 = 0;
    const pick = (list: P[] | undefined, prefix: string) =>
      list?.forEach((p, i) => {
        if (!path && p.placement?.mode === "ground" && typeof p.placement.x === "number") {
          path = `${prefix}${i}.placement.x`;
          x0 = p.placement.x;
        }
      });
    pick(scene.props, "props.");
    scene.scenes?.forEach((sc, si) => pick(sc.props, `scenes.${si}.props.`));
    if (!path) return null;
    // Drawn = the first stage frame after the store holds the edited film.
    const proto = Object.getPrototypeOf(stage) as { renderAt: (...a: unknown[]) => void };
    const orig = proto.renderAt;
    const runs: number[] = [];
    for (let k = 0; k < 3; k += 1) {
      const before = store.getState().scene;
      const drawn = new Promise<number>((resolve) => {
        proto.renderAt = function (this: unknown, ...a: unknown[]) {
          orig.apply(this, a);
          if (store.getState().scene !== before) resolve(performance.now());
        };
        setTimeout(() => resolve(-1), 5000);
      });
      const t0 = performance.now();
      await store.getState().patchScene([{ path, value: x0 + 0.05 * (k + 1) }], { unlock: true });
      const t1 = performance.now();
      const at = await drawn;
      runs.push(at < 0 ? -1 : Math.round(at - t0));
      runs.push(Math.round(t1 - t0));
    }
    proto.renderAt = orig;
    return runs;
  });
  // Export (Final, 30 fps): profile the first 30 s, read progress, then cancel.
  await page.getByTestId("tab-pipeline").click();
  await page.getByTestId("desk-approve-lock").click();
  await page.getByTestId("desk-export-mp4").click();
  await expect(page.getByTestId("desk-export-cancel")).toBeVisible({ timeout: 30_000 });
  // Time each Final frame: render + GPU finish, and the gap to the next frame (encode, yields).
  await page.evaluate(() => {
    const w = window as unknown as { __mehanStage?: object; __finalTimes?: { render: number[]; gap: number[] } };
    if (!w.__mehanStage) return;
    const proto = Object.getPrototypeOf(w.__mehanStage) as { renderFinalFrame: (...a: unknown[]) => void };
    const orig = proto.renderFinalFrame;
    const times = { render: [] as number[], gap: [] as number[] };
    w.__finalTimes = times;
    let lastEnd = 0;
    proto.renderFinalFrame = function (this: { renderer: { getContext(): WebGL2RenderingContext } }, ...args: unknown[]) {
      const t0 = performance.now();
      if (lastEnd) times.gap.push(t0 - lastEnd);
      orig.apply(this, args);
      this.renderer.getContext().finish();
      lastEnd = performance.now();
      times.render.push(lastEnd - t0);
    };
  });
  // Progress over time: the wait before the first frame (voices) and the render rate after it.
  const exportStart = Date.now();
  const curve: Array<[number, number]> = [];
  const limitMs = Number(process.env.PERF_EXPORT_SEC ?? 30) * 1000;
  while (Date.now() - exportStart < limitMs) {
    const pct = await page.getByTestId("directors-desk").innerText().then((t) => Number(t.match(/(\d+)\s*%/)?.[1] ?? 0));
    curve.push([Math.round((Date.now() - exportStart) / 1000), pct]);
    if (pct >= 97) break;
    await page.waitForTimeout(2000);
  }
  const firstFrame = curve.find(([, p]) => p > 1);
  const last = curve[curve.length - 1]!;
  out.exportCurve = {
    voiceWaitSec: firstFrame?.[0] ?? null,
    lastSec: last[0],
    lastPct: last[1],
    projectedTotalSec: firstFrame && last[1] > firstFrame[1] ? Math.round(firstFrame[0] + ((last[0] - firstFrame[0]) * 97) / (last[1] - 1)) : null,
  };
  out.exportProgressText = [String(last[1])];
  out.finalFrameTimes = await page.evaluate(() => {
    const t = (window as unknown as { __finalTimes?: { render: number[]; gap: number[] } }).__finalTimes;
    if (!t || t.render.length === 0) return null;
    const med = (a: number[]) => +[...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!.toFixed(1);
    return { frames: t.render.length, renderMedMs: med(t.render), gapMedMs: t.gap.length ? med(t.gap) : null, gapMaxMs: Math.round(Math.max(...t.gap.slice(-500))) };
  });
  if (firstFrame && last[1] < 90) {
    out.exportRenderProfile = await profile(cdp, 8000);
    out.exportRenderStage = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
      return { gpu: dbg ? gl!.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "?" };
    });
  }
  await page.getByTestId("desk-export-cancel").click();

  // What an edit costs today: a full loadEpisode + one frame, profiled.
  const rebuildRun = () =>
    page.evaluate(() => {
      const rt = (window as unknown as { __mehanStage?: { activeLoad: object; loadEpisode(o: object): void; renderAt(t: number): void } }).__mehanStage;
      if (!rt) return null;
      const times: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const t0 = performance.now();
        rt.loadEpisode({ ...rt.activeLoad });
        rt.renderAt(1.5);
        times.push(performance.now() - t0);
      }
      return times.map((t) => Math.round(t));
    });
  out.rebuildMs = await rebuildRun();
  out.programChurn = await page.evaluate(() => {
    const rt = (window as unknown as { __mehanStage?: { activeLoad: object; loadEpisode(o: object): void; renderAt(t: number): void; renderer: { info: { programs: Array<{ cacheKey: string; name: string }> } } } }).__mehanStage;
    if (!rt) return null;
    const before = new Set(rt.renderer.info.programs.map((p) => p.cacheKey));
    rt.loadEpisode({ ...rt.activeLoad });
    rt.renderAt(1.5);
    const after = rt.renderer.info.programs;
    const fresh = after.filter((p) => !before.has(p.cacheKey));
    return { before: before.size, after: after.length, fresh: fresh.length, samples: fresh.slice(0, 6).map((p) => `${p.name} :: ${p.cacheKey.slice(0, 260)}`) };
  });
  out.rebuildProfile = await profile(cdp, 0, async () => {
    await rebuildRun();
  });
  mkdirSync(path.join(repoRoot, "test-results"), { recursive: true });
  writeFileSync(path.join(repoRoot, "test-results", `perf-probe-${info.project.name}.json`), `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify({ filmSec: (out.stage as { filmSec?: number } | null)?.filmSec, exportCurve: out.exportCurve, idle: out.idleFrames, play: out.playFrames, progress: out.exportProgressText }));
});
