/**
 * F7 in the Director: words a prop carries go on its text panel, doors and barriers open when a
 * beat says so, flags fly their nation, and every kit model carries its joints and mechanisms
 * into the engine.
 */
import { getOrParseCatalogGlbTemplate } from "@mehan-studio/engine";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { splitInWorldText, textDecalFor } from "../src/director/InWorldText.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { installNounKit, kitOpenJoints } from "../src/registries/nounKit/index.js";

installNounKit();

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, Record<string, unknown>>;

/** A street film (from the corpus) with these props and beats. */
function film(props: Array<{ id: string; name: string }>, beats: Array<{ visual: string; narration: string; focus?: string }>) {
  const base = corpus["rainy-street"]!;
  const raw = {
    ...base,
    world: { ...(base.world as object), weather: "clear", timeOfDay: "day" },
    props: props.map((p, i) => ({ ...p, importance: i === 0 ? "hero" : "support" })),
    beats: beats.map((b, i) => ({
      id: `b0${i + 1}`,
      narration: b.narration,
      speaker: "narrator",
      visual: b.visual,
      function: i === 0 ? "establish" : "reveal",
      focus: b.focus ?? "place",
      energy: "medium",
    })),
  };
  const r = intakeFilmIntent(raw);
  if (!r.intent) throw new Error(JSON.stringify(r));
  return directFilm(r.intent, { slug: "kit-test" });
}

const propsOf = (scene: ReturnType<typeof film>["scene"]) => scene.scenes.flatMap((a) => a.props);

describe("in-world text", () => {
  it("splits the thing from the words it carries", () => {
    expect(splitInWorldText(`Sign saying "Welcome Home"`)).toEqual({ name: "Sign", text: "Welcome Home" });
    expect(splitInWorldText("Papan bertuliskan “Selamat Datang”")).toEqual({ name: "Papan", text: "Selamat Datang" });
    expect(splitInWorldText("A shop sign that reads 'OPEN' above the door")).toEqual({ name: "A shop sign above the door", text: "OPEN" });
    expect(splitInWorldText("Billboard saying Fresh Bread Daily")).toEqual({ name: "Billboard", text: "Fresh Bread Daily" });
    // Apostrophes are not quotes; a name with no words stays whole.
    expect(splitInWorldText("The baker's oven")).toEqual({ name: "The baker's oven" });
    expect(splitInWorldText("Wooden crate")).toEqual({ name: "Wooden crate" });
    const long = splitInWorldText(`Sign saying "${"a".repeat(90)}"`);
    expect(long.truncated).toBe(true);
    expect(long.text!.length).toBe(64);
  });

  it("puts the words on the sign's board, facing the viewer", () => {
    const decal = textDecalFor("kit-signboard", "Welcome")!;
    expect(decal.position[1]).toBeCloseTo(1.4, 3);
    expect(decal.position[2]).toBeGreaterThan(0.075);
    expect(decal.rotationDeg).toEqual([0, 0, 0]);
    expect(decal.widthM).toBeLessThanOrEqual(1.56);
    expect(decal.heightM).toBeLessThanOrEqual(0.66);
    expect(textDecalFor("kit-teapot", "Welcome")).toBeNull();
  });

  it("stages a sign with its words, on a model that can carry them", () => {
    const f = film(
      [
        { id: "sign", name: `Sign saying "Selamat Datang"` },
        { id: "crate", name: "Wooden crate" },
      ],
      [
        { visual: "A sign stands by the road.", narration: "Welcome to the village.", focus: "sign" },
        { visual: "The crate sits by the sign.", narration: "Everything is ready." },
      ],
    );
    const sign = propsOf(f.scene).find((p) => p.id === "sign")!;
    expect(sign.source).toEqual({ type: "catalog", assetId: "kit-signboard" });
    expect(sign.decals?.[0]?.text).toBe("Selamat Datang");
    expect(propsOf(f.scene).find((p) => p.id === "crate")!.decals).toBeUndefined();
  });

  it("says so when a thing cannot show its words", () => {
    const f = film([{ id: "pot", name: `Teapot saying "Hello"` }], [{ visual: "A teapot.", narration: "Tea time." }]);
    expect(f.warnings.some((w) => w.includes("no surface for words"))).toBe(true);
  });
});

describe("opening things", () => {
  it("knows each kit model's hinges and their open pose", () => {
    expect(kitOpenJoints("kit-barrier")).toEqual([{ joint: "barrier_hinge", target: 1.45 }]);
    expect(kitOpenJoints("kit-gate").map((j) => j.joint).sort()).toEqual(["gate_left_hinge", "gate_right_hinge"]);
    // A ramp lowers: its open pose is the negative end of its range.
    expect(kitOpenJoints("kit-ramp")[0]!.target).toBeLessThan(0);
    expect(kitOpenJoints("kit-teapot")).toEqual([]);
    expect(kitOpenJoints("ceramic-mug")).toEqual([]);
  });

  it("opens the barrier when a beat lifts it, and closes it later", () => {
    const f = film(
      [{ id: "barrier", name: "Railway crossing barrier" }],
      [
        { visual: "A barrier blocks the road.", narration: "The road is closed.", focus: "barrier" },
        { visual: "The barrier lifts.", narration: "Now the cars may pass.", focus: "barrier" },
        { visual: "The barrier comes down and shuts.", narration: "A train is coming.", focus: "barrier" },
      ],
    );
    const asset = propsOf(f.scene).find((p) => p.id === "barrier")!.source;
    expect(asset).toEqual({ type: "catalog", assetId: "kit-barrier" });
    const moves = f.scene.beats.map((b) => b.propActions.filter((a) => a.joint).map((a) => [a.joint, a.target]));
    // Beat 1 says "closed" about a barrier that is already at rest: nothing moves.
    expect(moves).toEqual([[], [["barrier_hinge", 1.45]], [["barrier_hinge", 0]]]);
  });

  it("carries joints and mechanisms into the engine's model", () => {
    type Node = NonNullable<ReturnType<typeof getOrParseCatalogGlbTemplate>>["rootNodes"][number];
    const nodes = (list: readonly Node[]): Node[] => list.flatMap((n) => [n, ...nodes(n.children)]);
    const barrier = getOrParseCatalogGlbTemplate("kit-barrier")!;
    expect(barrier.joints.has("barrier_hinge")).toBe(true);
    const tank = nodes(getOrParseCatalogGlbTemplate("kit-tank")!.rootNodes);
    expect(tank.some((n) => n.mech?.kind === "tread")).toBe(true);
    const loco = nodes(getOrParseCatalogGlbTemplate("kit-steam-locomotive")!.rootNodes);
    expect(loco.some((n) => n.mech?.kind === "crank")).toBe(true);
    expect(loco.some((n) => n.mech?.kind === "spin" && n.mech.drive === "travel")).toBe(true);
    const flag = nodes(getOrParseCatalogGlbTemplate("kit-flag--indonesia")!.rootNodes);
    expect(flag.some((n) => n.mech?.kind === "wave")).toBe(true);
  });
});
