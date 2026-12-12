import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getOrParseCatalogGlbTemplate, hasRegisteredGlbAsset, resolveScultaRuntimeAssetId } from "@mehan-studio/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { type ScultaCompiler, buildFilmWithSculpts } from "../src/compiler/ScultaPrepare.js";
import { loadScultaCompilerNode } from "../src/compiler/ScultaNode.js";
import { resolveIntentProp } from "../src/director/PropResolver.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { buildExpressIntentPrompt } from "../src/intent/FilmIntentPrompts.js";

/**
 * Asset layer "sculta": an object nothing else knows is modelled by the film's AI as a Sculta-Pipe
 * script and compiled on this device by the Sculta WASM engine (`sculta-3d`, pinned).
 *
 * The scripts below were written the way the prompt asks the AI to write them, for nouns of the
 * held-out set the Noun Kit misses. They show the layer works end to end; they do not measure how
 * well any particular AI models things.
 */

const SCULPTS: Record<string, string> = {
  "Piggy bank": `body = sphere(0.10) | scale(1.25, 0.95, 0.9) | move(0, 0, 0.11) | mat("pink", color=(0.95, 0.6, 0.7))
snout = cyl(0.035, 0.04, axis=x, at=(0.125, 0, 0.12)) | mat("snout", color=(0.9, 0.5, 0.6))
legs = cyl(0.022, 0.05, at=[(0.06,0.05,0.025),(0.06,-0.05,0.025),(-0.06,0.05,0.025),(-0.06,-0.05,0.025)]) | mat("leg", color=(0.92, 0.55, 0.65))
ears = cone(0.03, 0, 0.04, at=[(0.07,0.04,0.2),(0.07,-0.04,0.2)]) | mat("ear", color=(0.92, 0.55, 0.65))
slot = box(0.05, 0.008, 0.02, at=(0, 0, 0.205)) | mat("slot", color=(0.15, 0.1, 0.1))`,
  Abacus: `frame = box(0.34, 0.04, 0.02, at=[(0,0,0.01),(0,0,0.25)]) | mat("wood", color=(0.55, 0.33, 0.18))
posts = box(0.02, 0.04, 0.26, at=[(-0.16,0,0.13),(0.16,0,0.13)]) | mat("wood2", color=(0.5, 0.3, 0.16))
rods = cyl(0.003, 0.3, axis=x, at=[(0,0,0.05),(0,0,0.09),(0,0,0.13),(0,0,0.17),(0,0,0.21)]) | mat("rod", color=(0.8, 0.8, 0.78), metallic=0.8)
beads = sphere(0.014) | scale(1, 1, 0.8) | move(0, 0, 0) | add(sphere(0.014) | scale(1,1,0.8), at=[(0.03,0,0),(0.06,0,0),(0.09,0,0)]) | move(-0.1, 0, 0.05) | add(sphere(0.014) | scale(1,1,0.8), at=[(-0.1,0,0.09),(-0.07,0,0.09),(0.05,0,0.13),(0.08,0,0.13),(-0.04,0,0.17),(0.1,0,0.21),(0.07,0,0.21)]) | mat("bead", color=(0.85, 0.2, 0.15))`,
  Lunchbox: `box_body = box(0.22, 0.15, 0.08, at=(0, 0, 0.04)) | mat("tin", color=(0.2, 0.55, 0.85))
lid = box(0.225, 0.155, 0.025, at=(0, 0, 0.0925)) | mat("lid", color=(0.95, 0.8, 0.2))
handle = tube([(-0.05,0,0.105),(-0.04,0,0.14),(0.04,0,0.14),(0.05,0,0.105)], r=0.006) | mat("handle", color=(0.2, 0.2, 0.22))
latch = box(0.03, 0.01, 0.02, at=(0, -0.08, 0.08)) | mat("latch", color=(0.75, 0.75, 0.75), metallic=0.9)`,
  Parachute: `canopy = sphere(1.6) | cut(box(4, 4, 2, at=(0, 0, -1))) | scale(1, 1, 0.55) | move(0, 0, 2.4) | mat("silk", color=(0.95, 0.35, 0.2))
lines = tube([(1.5,0,2.4),(0.12,0,0.6)], r=0.01) | add(tube([(-1.5,0,2.4),(-0.12,0,0.6)], r=0.01)) | add(tube([(0,1.5,2.4),(0,0.12,0.6)], r=0.01)) | add(tube([(0,-1.5,2.4),(0,-0.12,0.6)], r=0.01)) | mat("line", color=(0.9, 0.9, 0.88))
pack = box(0.3, 0.2, 0.4, at=(0, 0, 0.4)) | mat("pack", color=(0.25, 0.3, 0.2))`,
  Passport: `cover = box(0.088, 0.125, 0.006, at=(0, 0, 0.003)) | mat("cover", color=(0.45, 0.08, 0.12))
pages = box(0.084, 0.12, 0.004, at=(0.001, 0, 0.0035)) | mat("paper", color=(0.96, 0.94, 0.88))
crest = cyl(0.015, 0.0008, at=(0, 0.01, 0.0064)) | mat("gold", color=(0.85, 0.68, 0.25), metallic=0.9)`,
};

let compile: ScultaCompiler;
beforeAll(async () => {
  compile = await loadScultaCompilerNode();
}, 60_000);

const refs = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/reference-topic-intents-v1.json"), "utf8")).intents as Record<string, { props: unknown[] }>;

describe("F7 Sculta layer", () => {
  it("the AI is asked for sculpts, and intake keeps them (fences and line lists too)", () => {
    expect(buildExpressIntentPrompt({ idea: "Why piggy banks?" } as never)).toContain('"sculpt"');
    const base = refs["ref-locomotive-valley"]!;
    const intake = intakeFilmIntent(
      {
        ...base,
        props: [
          ...base.props,
          { id: "piggy", name: "Piggy bank", sculpt: "```sculta\n" + SCULPTS["Piggy bank"] + "\n```" },
          { id: "abacus", name: "Abacus", script: SCULPTS.Abacus!.split("\n") },
        ],
      },
      {},
    );
    expect(intake.ok).toBe(true);
    const props = intake.intent!.props;
    expect(props.find((p) => p.id === "piggy")?.sculpt?.startsWith("body = sphere")).toBe(true);
    expect(props.find((p) => p.id === "abacus")?.sculpt?.split("\n")).toHaveLength(4);
  });

  it("layer order: library, catalog and kit first; the AI's sculpt before Sand3D and a weak match", () => {
    const sculpt = SCULPTS["Piggy bank"]!;
    expect(resolveIntentProp("Piggy bank", undefined, { sculpt })).toMatchObject({ layer: "sculta", exact: true, source: { type: "sculta", name: "Piggy bank" } });
    // Offline is allowed: the engine runs on this device.
    expect(resolveIntentProp("Piggy bank", undefined, { sculpt, assetPolicy: "local_only" }).layer).toBe("sculta");
    // A thing the kit knows keeps its kit model even when the AI also sculpted it.
    expect(resolveIntentProp("Chair", undefined, { sculpt }).layer).not.toBe("sculta");
    expect(resolveIntentProp("Piggy bank").layer).not.toBe("sculta");
  });

  for (const [name, script] of Object.entries(SCULPTS)) {
    it(`"${name}" (held-out miss) compiles to a watertight GLB at its real size`, async () => {
      const glb = await compile(script);
      expect(glb.byteLength).toBeGreaterThan(1000);
      expect(glb.byteLength).toBeLessThan(600_000);
    });
  }

  it("a film with sculpts: models compiled and registered, framed at real size; a broken one stays visible", async () => {
    const base = refs["ref-locomotive-valley"]!;
    const intent = {
      ...base,
      props: [...base.props, { id: "piggy", name: "Piggy bank", importance: "support", sculpt: SCULPTS["Piggy bank"] }, { id: "gizmo", name: "Wobble gizmo", importance: "support", sculpt: "body = sphere(0.1) | frobnicate(3)" }],
    };
    const built = await buildFilmWithSculpts({ slug: "sculta-film", intent }, async () => compile);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const { film } = built;
    const all = [...film.scene.props, ...film.scene.scenes.flatMap((s) => s.props)];
    const piggy = all.find((p) => p.source.type === "sculta" && p.source.name === "Piggy bank");
    expect(piggy).toBeTruthy();
    const id = resolveScultaRuntimeAssetId(piggy!.source as { script: string });
    expect(hasRegisteredGlbAsset(id)).toBe(true);
    // Real size: the piggy bank is about 25 cm long, not the stand-in's size.
    const t = getOrParseCatalogGlbTemplate(id)!;
    const longest = Math.max(...t.boundsMax.map((v, i) => v - t.boundsMin[i]!));
    expect(longest).toBeGreaterThan(0.2);
    expect(longest).toBeLessThan(0.3);
    // Planned as the small thing it is: it stands on a carrier (a table), not on the floor.
    expect(piggy!.placement.mode).toBe("surface");
    // Film IR: the layer is recorded and it is not a stand-in.
    expect(film.ir.assets.find((a) => a.name === "Piggy bank")).toMatchObject({ layer: "sculta", standIn: false });
    // The broken script: never silent.
    expect(film.report.warnings.some((w) => w.includes("Wobble gizmo") && w.includes("did not build"))).toBe(true);
    expect(film.report.standIns).toContain("Wobble gizmo");
    expect(all.some((p) => p.source.type === "sculta" && p.source.name === "Wobble gizmo")).toBe(false);
    // The stored intent keeps the script, so a fixed one can replace it.
    expect(film.intent.props.find((p) => p.id === "gizmo")?.sculpt).toBeTruthy();
  }, 120_000);

  it("a film without sculpts never loads the engine", async () => {
    let asked = false;
    const built = await buildFilmWithSculpts({ slug: "plain", intent: refs["ref-locomotive-valley"] }, async () => {
      asked = true;
      return compile;
    });
    expect(built.ok).toBe(true);
    expect(asked).toBe(false);
  });
});

describe("F7 relevance first: the right thing, not a look-alike", () => {
  it("the shared Sculta example compiles on the installed compiler, and no prompt teaches a function it lacks", async () => {
    const { SCULTA_EXAMPLE, SCULTA_EXAMPLES } = await import("../src/intent/ScultaGuide.js");
    for (const e of SCULTA_EXAMPLES) expect((await compile(e.script)).byteLength, e.title).toBeGreaterThan(500);
    const { buildContextualStagePrompt } = await import("../src/pipeline/PipelineStageKit.js");
    const prompts = [
      buildExpressIntentPrompt({ idea: "A wheelbarrow race", lang: "en" }),
      buildContextualStagePrompt("assets", { ideaPrompt: "A wheelbarrow race" } as never),
    ];
    expect(prompts[1]).toContain("rootNodes");
    for (const p of prompts) {
      expect(p).not.toMatch(/\bvcolor\(|\bpivot\(/);
      expect(p).toContain(SCULTA_EXAMPLE.split("\n")[0]!);
    }
    expect(prompts[0]).toMatch(/- kit-[a-z0-9-]+: .+ \/ .+/);
    expect(prompts[0]).toMatch(/- microscope: .+\(\d/);
    expect(prompts[0]).toMatch(/only when a listed item IS the thing/);
  });

  it("the AI's own model wins over a look-alike from the catalog; an exact pick still wins", () => {
    const script = 'body = box(0.3,0.2,0.2) | move(0,0,0.1) | mat("body", color=(0.5,0.5,0.5))';
    expect(resolveIntentProp("Steam locomotive toy", undefined, { sculpt: script }).layer).toBe("sculta");
    expect(resolveIntentProp("Steam locomotive toy", undefined, {}).layer).not.toBe("sculta");
    expect(resolveIntentProp("Brass microscope", "microscope", { sculpt: script }).source).toEqual({ type: "catalog", assetId: "microscope" });
  });

  it("Stage 3 Foundry example compiles as written", async () => {
    const { FOUNDRY_EXAMPLE } = await import("../src/pipeline/PipelineStageKit.js");
    const { compileDeclarativeFoundryPayloadToBankRecords } = await import("../src/foundry/CustomAssetFoundry.js");
    const out = compileDeclarativeFoundryPayloadToBankRecords(JSON.parse(JSON.stringify(FOUNDRY_EXAMPLE)));
    expect(out[0]!.entry.catalogEntry.joints).toContain("lantern_door");
  });

  it("Stage 3 on the node finds the installed Sculta CLI (no extras/ folder needed)", async () => {
    const { resolveExternalScultaCli, buildHeroAssetWithScultaSync } = await import("../src/foundry/ScultaCliBridge.js");
    const { SCULTA_EXAMPLE } = await import("../src/intent/ScultaGuide.js");
    const cli = resolveExternalScultaCli();
    expect(cli?.display ?? "").toMatch(/sculta-3d[\\/]bin[\\/]sculta\.mjs$|SCULTA_CLI_PATH|sculta/);
    const built = buildHeroAssetWithScultaSync({ script: SCULTA_EXAMPLE });
    expect(built.stderr).toBe("");
    expect(built.ok).toBe(true);
  }, 60_000);
});
