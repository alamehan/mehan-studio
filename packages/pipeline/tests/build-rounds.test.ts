import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { assessReadiness, buildRoundPrompt, mergeRoundReply } from "../src/intent/BuildRounds.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { SCULTA_EXAMPLE_LAMP } from "../src/intent/ScultaGuide.js";

const refs = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/reference-topic-intents-v1.json"), "utf8")).intents as Record<string, unknown>;
const intentOf = (id: string) => intakeFilmIntent(JSON.stringify(refs[id])).intent!;

describe("Build before shooting: rounds until ready", () => {
  it("reads how each thing is modelled and how full each area is", () => {
    const intent = intentOf("ref-blizzard-expedition");
    const film = directFilm(intent, { slug: "b" });
    const r = assessReadiness({ intent, scene: film.scene, standIns: [] });
    expect(r.areas.map((a) => a.id)).toEqual(["ice", "tent"]);
    expect(r.areas.every((a) => a.target > 0)).toBe(true);
    expect(r.things).toHaveLength(intent.props.length);
    expect(r.score).toBeGreaterThan(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });

  it("a hero that is a stand-in or a model that did not build keeps the film from 'enough'", () => {
    const intent = intentOf("ref-blizzard-expedition");
    const odd = { ...intent, props: [...intent.props, { id: "frost-gauge", name: "Brass frost gauge contraption", importance: "hero" as const }] };
    const r = assessReadiness({ intent: odd, scene: null, standIns: ["Brass frost gauge contraption"] });
    expect(r.ready).toBe(false);
    expect(r.blockers).toContain("Brass frost gauge contraption");
  });

  it("the round prompt carries the film, the areas, every thing with its status, the catalog and the Sculta guide", () => {
    const intent = intentOf("ref-blizzard-expedition");
    const film = directFilm(intent, { slug: "b" });
    const r = assessReadiness({ intent, scene: film.scene });
    const p = buildRoundPrompt({ intent, readiness: r, round: 2, styleId: "cinema-3d" });
    expect(p).toContain("build round 2");
    expect(p).toMatch(/- ice: .+wants at least \d+/);
    for (const t of intent.props) expect(p).toContain(`- ${t.id}: ${t.name}`);
    expect(p).toContain('"props"');
    expect(p).toMatch(/- kit-[a-z0-9-]+: /);
    expect(p).toContain("Sculta-Pipe");
    const focused = buildRoundPrompt({ intent, readiness: r, round: 3, focusAreaId: "tent" });
    expect(focused).toContain('Fill the area "tent"');
  });

  it("a reply replaces things by id and adds things to an area; the new thing stands in that area", () => {
    const intent = intentOf("ref-blizzard-expedition");
    const target = intent.props[0]!;
    const reply = [
      "Here you go:",
      "```json",
      JSON.stringify({
        props: [
          { id: target.id, sculpt: SCULTA_EXAMPLE_LAMP },
          { id: "camp-stool", name: "Folding camp stool", importance: "dressing", location: "tent", sculpt: SCULTA_EXAMPLE_LAMP.replace(/0\.13/g, "0.12") },
        ],
      }),
      "```",
    ].join("\n");
    const m = mergeRoundReply(intent, reply);
    expect(m.ok).toBe(true);
    expect(m.updated).toContain(target.name);
    expect(m.added).toContain("Folding camp stool");
    const next = m.intent!;
    expect(next.props.find((p) => p.id === target.id)!.sculpt).toBe(SCULTA_EXAMPLE_LAMP);
    expect(next.props.find((p) => p.id === target.id)!.catalogId).toBeUndefined();
    expect(next.props.find((p) => p.id === "camp-stool")!.location).toBe("tent");
    const film = directFilm(next, { slug: "b2" });
    const actsWithStool = film.scene.scenes.filter((a) => a.props.some((p) => p.id === "camp-stool"));
    expect(actsWithStool.length).toBeGreaterThan(0);
    // Only in the tent (the acts run ice, tent, ice).
    expect(actsWithStool.every((a) => a.environment.builder === "interior_room")).toBe(true);
    expect(film.scene.scenes.filter((a) => a.environment.builder !== "interior_room").some((a) => a.props.some((p) => p.id === "camp-stool"))).toBe(false);
    // The round made things better, never worse.
    expect(assessReadiness({ intent: next, scene: film.scene }).score).toBeGreaterThanOrEqual(assessReadiness({ intent, scene: directFilm(intent, { slug: "b" }).scene }).score);
  });

  it("a reply without a props list is refused with a plain reason", () => {
    const m = mergeRoundReply(intentOf("ref-blizzard-expedition"), "Sorry, I cannot help.");
    expect(m.ok).toBe(false);
    expect(m.problems[0]).toMatch(/props/);
  });
});
