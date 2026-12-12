/**
 * F6 cast matrix: every cast value of the coverage briefs (none, one, group, crowd, animals,
 * faces on objects) compiles, through the film service, to what the engine stages: bodies with
 * Character Kit outfits, instanced crowds and herds behind the action, talking objects with faces,
 * emotes over heads and physics events on props.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { buildFilm } from "../src/compiler/FilmService.js";
import { emoteForBeat, physicsEventForBeat } from "../src/director/DirectorBrain.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { buildExpressIntentPrompt } from "../src/intent/FilmIntentPrompts.js";
import { accessoryForRole, planCrowd, speciesFromWords } from "../src/registries/crowds.js";

const root = resolve(__dirname, "../../..");
const briefs = JSON.parse(readFileSync(resolve(root, "benchmarks/coverage-briefs-v2.json"), "utf8")) as { briefs: Array<{ axes: Record<string, string | string[]> }> };

type Obj = Record<string, unknown>;
const LOC = (id: string, extra: Obj = {}): Obj => ({ id, place: "a green meadow by a farm", setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "clear", mood: "wonder", ...extra });
const beat = (i: number, extra: Obj = {}): Obj => ({ id: `b${String(i).padStart(2, "0")}`, narration: `Line number ${i} of the story.`, speaker: "narrator", visual: "Something moves.", function: i === 1 ? "establish" : "explain", focus: "place", ...extra });

function intent(extra: Obj): Obj {
  return {
    schema: "mehan.film_intent/v3",
    title: "Cast matrix",
    hook: "Look at this.",
    logline: "A short film for the cast matrix.",
    lang: "en",
    genre: "fiction",
    aspect: "16:9",
    duration: "standard",
    locations: [LOC("meadow")],
    cast: [],
    props: [],
    beats: [beat(1), beat(2), beat(3)],
    ...extra,
  };
}

function film(extra: Obj): SceneDocumentV1 {
  const res = buildFilm({ slug: "cast-matrix", intent: intent(extra) });
  if (!res.ok) throw new Error(`refused: ${JSON.stringify(res.intake).slice(0, 400)}`);
  return res.film.scene;
}

/** One film per cast value (what an AI intent would say for a brief on that axis). */
const CELLS: Record<string, () => SceneDocumentV1> = {
  none: () => film({ props: [{ id: "leaf", name: "an autumn leaf", importance: "hero" }], beats: [beat(1, { focus: "leaf" }), beat(2), beat(3)] }),
  one: () => film({ cast: [{ id: "baker", name: "Mira", role: "baker", look: "main" }] }),
  group: () =>
    film({
      cast: [
        { id: "king", name: "Arthur", role: "the old king", look: "alamehan" },
        { id: "chef", name: "Rosa", role: "palace chef", look: "alamehan_npc" },
        { id: "guard", name: "Bram", role: "royal guard soldier", look: "alamehan_npc" },
        { id: "farmer", name: "Tani", role: "farmer", look: "alamehan_npc", accessory: "glasses" },
      ],
    }),
  crowd: () =>
    film({
      cast: [{ id: "guide", name: "Guide", role: "host", look: "main" }],
      crowds: [{ id: "legion", what: "Roman soldiers marching to the fort", count: 120 }],
    }),
  animals: () =>
    film({
      locations: [LOC("tundra", { place: "a frozen tundra", weather: "snow" }), LOC("reef", { place: "a coral reef", setting: "underwater" }), LOC("garden", { place: "under a rose bush", setting: "micro", scale: "macro" })],
      crowds: [
        { id: "herd", what: "a herd of woolly mammoths", count: 9, location: "tundra" },
        { id: "school", what: "a school of clownfish", count: 40, location: "reef" },
        { id: "ants", what: "worker ants carrying crumbs", count: 30, location: "garden" },
        { id: "bees", what: "bees", count: 25, location: "garden" },
      ],
      beats: [beat(1, { location: "tundra" }), beat(2, { location: "reef" }), beat(3, { location: "garden" })],
    }),
  "faces-on-objects": () =>
    film({
      cast: [{ id: "tock", name: "Tock", role: "a grumpy old clock", prop: "clock" }],
      props: [
        { id: "clock", name: "a tall grandfather clock", importance: "hero" },
        { id: "kettle", name: "a cheerful kettle", importance: "support", face: true },
      ],
      beats: [beat(1, { focus: "clock" }), beat(2, { speaker: "actor:tock", narration: "Who wound me so tight?", focus: "tock" }), beat(3, { focus: "kettle" })],
    }),
};

describe("F6 cast matrix", () => {
  it("covers every cast value the coverage briefs use", () => {
    const used = new Set(briefs.briefs.flatMap((b) => [b.axes.cast ?? []].flat()));
    expect(used.size).toBeGreaterThanOrEqual(6);
    for (const v of used) expect(CELLS[v], `cast: ${v}`).toBeDefined();
  });

  it("none: no bodies and no crowds; the film is about its things", () => {
    const s = CELLS.none!();
    expect(s.cast).toHaveLength(0);
    expect(s.crowds).toHaveLength(0);
    expect(s.scenes[0]!.props.length).toBeGreaterThan(0);
  });

  it("one: one staged body", () => {
    const s = CELLS.one!();
    expect(s.cast).toHaveLength(1);
    expect(s.scenes[0]!.castPlacements.filter((c) => c.visible !== false)).toHaveLength(1);
  });

  it("group: the Character Kit dresses each role; an asked-for accessory wins", () => {
    const s = CELLS.group!();
    const acc = Object.fromEntries(s.cast.map((c) => [c.id, c.accessory]));
    expect(acc).toEqual({ king: "crown", chef: "chef_hat", guard: "helmet", farmer: "glasses" });
    expect(s.scenes[0]!.castPlacements.filter((c) => c.visible !== false)).toHaveLength(4);
  });

  it("crowd: Roman soldiers march in rows behind the action, in red with helmets", () => {
    const s = CELLS.crowd!();
    expect(s.crowds).toHaveLength(1);
    const c = s.crowds[0]!;
    expect(c).toMatchObject({ species: "person", count: 120, formation: "march", activity: "walk", accessory: "helmet", facingDeg: 90 });
    expect(c.palette?.[0]).toBe(0xa61c1c);
    // Behind the stage (the cameras look toward -z) and wide enough to cross the set.
    expect(c.area.z + c.area.depth / 2).toBeLessThan(-1.5);
    expect(c.area.width).toBeGreaterThan(8);
  });

  it("animals: each herd, school and swarm is its own species, in its own place, doing its own thing", () => {
    const s = CELLS.animals!();
    const by = Object.fromEntries(s.crowds.map((c) => [c.species, c]));
    expect(Object.keys(by).sort()).toEqual(["ant", "bee", "fish", "mammoth"]);
    expect(by.mammoth).toMatchObject({ sceneId: "s01", activity: "walk", formation: "line" });
    expect(by.fish).toMatchObject({ sceneId: "s02", activity: "swim", formation: "swarm" });
    // In an insect's world the insects are big; worker ants carrying crumbs shuttle about.
    expect(by.ant).toMatchObject({ sceneId: "s03", activity: "work" });
    expect(by.ant!.sizeScale).toBeGreaterThan(2);
    expect(by.bee).toMatchObject({ sceneId: "s03", activity: "fly" });
    const actOf = Object.fromEntries(s.scenes.map((a) => [a.id, a.environment.builder]));
    expect(actOf.s02).toBe("underwater_reef");
    expect(actOf.s03).toBe("micro_world");
  });

  it("faces on objects: the clock IS a character (no body, a face that speaks); the kettle has a face", () => {
    const s = CELLS["faces-on-objects"]!();
    const tock = s.cast.find((c) => c.id === "tock")!;
    expect(tock.embodiedPropId).toBe("clock");
    for (const act of s.scenes) {
      expect(act.castPlacements.find((c) => c.actorId === "tock")?.visible).toBe(false);
      const clock = act.props.find((p) => p.id === "clock");
      if (clock) expect(clock.face).toMatchObject({ speakerId: "tock" });
      const kettle = act.props.find((p) => p.id === "kettle");
      if (kettle) {
        expect(kettle.face).toBeDefined();
        expect(kettle.face?.speakerId).toBeUndefined();
      }
    }
    const b2 = s.beats.find((b) => b.id === "b02")!;
    expect(b2.speaker).toBe("actor:tock");
    // The clock asks a question: a "?" pops over it.
    expect(b2.actions.find((a) => a.actorId === "tock")?.emote).toBe("question");
    // A shot about Tock frames the clock.
    expect(s.cameraTrack.find((k) => k.id === "cam-b02")?.framing).toMatchObject({ subjectId: "clock" });
  });
});

describe("F6 Character Kit, emotes and physics events", () => {
  it("roles imply outfits in English and Indonesian; crowds read their species and habits", () => {
    expect(accessoryForRole("none", "raja yang bijak")).toBe("crown");
    expect(accessoryForRole("none", "astronaut")).toBe("space_helmet");
    expect(accessoryForRole("none", "petani padi")).toBe("straw_hat");
    expect(accessoryForRole("none", "the narrator")).toBe("none");
    expect(speciesFromWords("sekawanan sapi")).toBe("cow");
    expect(speciesFromWords("a flock of seagulls")).toBe("bird");
    expect(speciesFromWords("pasukan semut")).toBe("ant");
    expect(speciesFromWords("factory workers")).toBe("person");
    expect(planCrowd({ what: "fans cheering the team", builder: "open_horizon" })).toMatchObject({ species: "person", activity: "cheer", accessory: "cap" });
    expect(planCrowd({ what: "pyramid builders hauling stone", builder: "open_horizon" })).toMatchObject({ activity: "work", accessory: "hardhat" });
    expect(planCrowd({ what: "cows", builder: "open_horizon" })).toMatchObject({ species: "cow", activity: "graze" });
  });

  it("emotes mark questions, ideas, shocks and love; plain lines get none", () => {
    const b = (narration: string, speaker = "actor:a") => ({ id: "b01", narration, speaker, visual: "v", function: "explain" as const, focus: "place", energy: "medium" as const });
    expect(emoteForBeat(b("Why is the sky blue?"), undefined)).toBe("question");
    expect(emoteForBeat(b("Why is the sky blue?", "narrator"), undefined)).toBeUndefined();
    expect(emoteForBeat(b("Here it is."), "idea")).toBe("idea");
    expect(emoteForBeat(b("Watch out."), "shock")).toBe("exclaim");
    expect(emoteForBeat(b("I love this bread.", "actor:a"), undefined)).toBe("love");
    expect(emoteForBeat(b("Mix the flour."), "focused")).toBeUndefined();
  });

  it("physics events: asked for, or named on the subject in the visual; other words do not trigger them", () => {
    const b = (visual: string, event?: "fall" | "topple" | "bounce" | "shatter") => ({ id: "b01", narration: "n", speaker: "narrator", visual, function: "explain" as const, focus: "place", energy: "medium" as const, ...(event ? { event } : {}) });
    expect(physicsEventForBeat(b("anything", "bounce"), "ball")).toBe("bounce");
    expect(physicsEventForBeat(b("The vase falls off the shelf"), "a blue vase")).toBe("fall");
    expect(physicsEventForBeat(b("The glass shatters on the floor"), "drinking glass")).toBe("shatter");
    expect(physicsEventForBeat(b("Vas itu pecah berkeping-keping"), "vas bunga")).toBe("shatter");
    expect(physicsEventForBeat(b("Prices fall all year"), "a blue vase")).toBeUndefined();
  });

  it("a beat event becomes a prop motion with its effect (shards, dust)", () => {
    const s = film({
      props: [
        { id: "vase", name: "a blue vase", importance: "hero" },
        { id: "crate", name: "a wooden crate", importance: "support" },
      ],
      beats: [beat(1, { focus: "vase" }), beat(2, { focus: "vase", event: "shatter" }), beat(3, { focus: "crate", visual: "The wooden crate falls from above" })],
    });
    const b2 = s.beats.find((b) => b.id === "b02")!.propActions;
    expect(b2.map((a) => a.motion ?? a.vfx)).toEqual(expect.arrayContaining(["shatter", "shatter_burst"]));
    const b3 = s.beats.find((b) => b.id === "b03")!.propActions;
    expect(b3.map((a) => a.motion ?? a.vfx)).toEqual(expect.arrayContaining(["fall", "impact_dust"]));
  });
});

describe("F6 intake and prompt", () => {
  it("reads crowds, talking objects and events from a loose Indonesian reply", () => {
    const res = intakeFilmIntent({
      judul: "Jam yang bicara",
      lang: "id",
      world: { tempat: "sebuah peternakan", setting: "outdoor" },
      tokoh: [{ nama: "Tik", peran: "jam tua", benda: "jam dinding" }],
      kerumunan: [{ apa: "sekawanan sapi", jumlah: "30", aktivitas: "merumput" }],
      adegan: [
        { narasi: "Halo, aku Tik!", pembicara: "Tik", visual: "Jam itu berkedip" },
        { narasi: "Gelasnya jatuh.", visual: "Sebuah gelas pecah", peristiwa: "pecah" },
      ],
    });
    expect(res.ok, JSON.stringify(res.errors)).toBe(true);
    const it = res.intent!;
    expect(it.cast[0]!.prop).toBe("jam-dinding");
    expect(it.props.some((p) => p.id === "jam-dinding")).toBe(true);
    expect(it.crowds[0]).toMatchObject({ what: "sekawanan sapi", count: 30, activity: "graze" });
    expect(it.beats[1]!.event).toBe("shatter");
  });

  it("the AI's prompt lists crowds, animals, talking objects and events", () => {
    const p = buildExpressIntentPrompt({ idea: "a farm", lang: "en" });
    for (const word of ['"crowds"', "mammoth", '"prop"', '"face"', '"event"', "crown"]) expect(p, word).toContain(word);
  });
});
