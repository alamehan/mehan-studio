/**
 * F8 gate (Cinematic): the shot recipe book, the editing tempo, transitions, the film look and
 * HUD graphics; then the six reference-topic briefs, each directed to a film that scores at
 * least 11 of 12 on the cinematic score with clean framing and no lint error.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateCameraAt, getActWallBoxes, solveActPlacements } from "@mehan-studio/engine";
import { CameraKeyframeSchema, resolveActiveSceneActAtTime, resolveTimeAnchor, type SceneDocumentV1 } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import {
  autoHudForBeat,
  recipeById,
  resolveFilmLook,
  SHOT_RECIPES,
  shotCutsForBeat,
  transitionForBeat,
} from "../src/director/Cinematography.js";
import { directFilm } from "../src/director/DirectorBrain.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { runMathSafeZoneLinter } from "../src/lint/MathSafeZoneLinter.js";
import { scoreCinematic } from "../src/qa/CinematicScore.js";
import { buildPacedWordMap, evaluateFraming } from "../src/qa/FramingGate.js";

const refs = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/reference-topic-intents-v1.json"), "utf8")).intents as Record<string, unknown>;
const briefs = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/coverage-briefs-v2.json"), "utf8")).briefs as Array<{ id: string; kind: string; aspect: string }>;

type Beat = Parameters<typeof transitionForBeat>[0];
const beat = (over: Partial<Beat>): Beat => ({
  id: "b01",
  narration: "A plain line of narration.",
  speaker: "narrator",
  visual: "Something on screen",
  function: "explain",
  focus: "place",
  energy: "medium",
  ...over,
});

const directed = new Map<string, ReturnType<typeof directFilm>>();
function filmOf(id: string) {
  let f = directed.get(id);
  if (!f) {
    const intake = intakeFilmIntent(JSON.stringify(refs[id]));
    expect(intake.intent, `${id} intake`).toBeTruthy();
    f = directFilm(intake.intent!, { slug: id });
    directed.set(id, f);
  }
  return f;
}

function poseAt(scene: SceneDocumentV1, t: number) {
  const wm = buildPacedWordMap(scene);
  const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wm, t);
  return evaluateCameraAt({ scene, wordMap: wm, layout: solveActPlacements(scene, activeAct, actLocalSec), timeSec: t, wallBoxes: getActWallBoxes(activeAct.environment) });
}

describe("F8 shot recipes", () => {
  it("has 30+ recipes with unique ids, each a valid camera preset", () => {
    expect(SHOT_RECIPES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(SHOT_RECIPES.map((r) => r.id)).size).toBe(SHOT_RECIPES.length);
    for (const r of SHOT_RECIPES) {
      const kf = CameraKeyframeSchema.safeParse({
        id: "k",
        at: { kind: "word", beatId: "b01", wordIndex: 0, offsetSec: 0 },
        framing: { kind: "preset", shot: r.shot, subjectId: "x", ...(r.move ? { move: r.move } : {}), ...(r.mask ? { mask: r.mask } : {}), ...(r.dutchDeg ? { dutchDeg: r.dutchDeg } : {}) },
      });
      expect(kf.success, r.id).toBe(true);
    }
    // The signature shots of the reference films are all in the book.
    for (const id of ["pov-binocular", "pov-keyhole", "first-person-hands", "macro-insert", "aerial-flyover", "wheel-height-track", "crash-zoom", "rack-focus", "dolly-zoom"]) {
      expect(recipeById(id), id).toBeDefined();
    }
    expect(recipeById("crash zoom")?.id).toBe("crash-zoom");
    expect(recipeById("wheel_height")?.shot).toBe("wheel_height");
  });

  it("cuts a beat into 1.5–3 s shots on phrase starts, never under 4 words", () => {
    expect(shotCutsForBeat(beat({ narration: "Short line here." }), [0])).toEqual([0]);
    const long = beat({ narration: "Each arch pushes its load sideways into the next one, all the way down to the solid rock below." });
    const cuts = shotCutsForBeat(long, [0, 12]);
    expect(cuts.length).toBeGreaterThanOrEqual(2);
    // The even cut at word 13 moves to the phrase start at word 12.
    expect(cuts).toContain(12);
    for (let i = 1; i < cuts.length; i += 1) expect(cuts[i]! - cuts[i - 1]!).toBeGreaterThanOrEqual(4);
    // High energy cuts faster than low energy.
    expect(shotCutsForBeat({ ...long, energy: "high" }, [0]).length).toBeGreaterThanOrEqual(shotCutsForBeat({ ...long, energy: "low" }, [0]).length);
  });

  it("reads transitions from the beat: time jumps, flashes, whips and match cuts", () => {
    const prev = beat({ id: "b01" });
    expect(transitionForBeat(beat({ id: "b02", narration: "Three years later the bridge was done." }), prev, false)).toBe("time");
    expect(transitionForBeat(beat({ id: "b02", function: "climax", energy: "high" }), prev, false)).toBe("flash");
    expect(transitionForBeat(beat({ id: "b02", narration: "Meanwhile, in the cab, the gauge climbs." }), prev, false)).toBe("whip");
    expect(transitionForBeat(beat({ id: "b02", narration: "Just like the arch, the dome holds itself." }), prev, true)).toBe("match");
    expect(transitionForBeat(beat({ id: "b02", transition: "time" }), prev, false)).toBe("time");
    expect(transitionForBeat(beat({ id: "b01" }), undefined, false)).toBe("cut");
  });

  it("picks a film look from mood, time, era, scale and weather", () => {
    const base = { place: "x", setting: "outdoor", scale: "room", timeOfDay: "noon", weather: "clear", mood: "calm" } as const;
    expect(resolveFilmLook({ ...base, mood: "playful" }).saturation).toBeGreaterThan(1.1);
    expect(resolveFilmLook({ ...base, mood: "melancholy" }).saturation).toBeLessThan(0.9);
    expect(resolveFilmLook({ ...base, timeOfDay: "golden_hour" }).warmth).toBeGreaterThan(0.2);
    expect(resolveFilmLook({ ...base, timeOfDay: "night" }).warmth).toBeLessThan(0);
    expect(resolveFilmLook({ ...base, era: "1850s" }).warmth).toBeGreaterThan(0.1);
    expect(resolveFilmLook({ ...base, scale: "landscape" }).haze01).toBeGreaterThan(0.3);
    expect(resolveFilmLook({ ...base, scale: "village" }).tiltShift01).toBeGreaterThan(0.3);
    expect(resolveFilmLook({ ...base, weather: "fog" }).haze01).toBeGreaterThanOrEqual(0.55);
    expect(resolveFilmLook({ ...base, timeOfDay: "golden_hour" }).id).toMatch(/^[a-z0-9-]+$/);
  });

  it("finds the HUD graphic a line calls for (EN and ID)", () => {
    expect(autoHudForBeat(beat({ narration: "In 1851 the bridge opened." }))).toMatchObject({ kind: "calendar", value: "1851" });
    expect(autoHudForBeat(beat({ narration: "An old photo from 1912 shows the dock." }))).toMatchObject({ kind: "photo" });
    expect(autoHudForBeat(beat({ narration: "That is a myth." }))).toMatchObject({ kind: "cross" });
    expect(autoHudForBeat(beat({ narration: "Ternyata itu terbukti benar." }))).toMatchObject({ kind: "check", label: "Fakta" });
    expect(autoHudForBeat(beat({ narration: "The train left at 9 am sharp." }))).toMatchObject({ kind: "clock", to: "9" });
    expect(autoHudForBeat(beat({ narration: "Kereta berangkat dari Jakarta ke Bandung." }))).toMatchObject({ kind: "map", from: "Jakarta", to: "Bandung" });
    expect(autoHudForBeat(beat({ narration: "It became the world's tallest tower." }))).toMatchObject({ kind: "badge" });
    expect(autoHudForBeat(beat({ narration: "Nothing special happens here." }))).toBeNull();
  });

  it("keeps a beat's shot, transition and chart bars through intake", () => {
    const raw = refs["ref-locomotive-valley"] as { beats: Array<Record<string, unknown>> };
    const intent = intakeFilmIntent(JSON.stringify(raw)).intent!;
    const b02 = intent.beats.find((b) => b.id === "b02")!;
    const b03 = intent.beats.find((b) => b.id === "b03")!;
    const b05 = intent.beats.find((b) => b.id === "b05")!;
    expect(b02.shot).toBe("pov-binocular");
    expect(b05.transition).toBe("whip");
    expect(b03.hud?.items?.map((i) => i.label)).toEqual(["Elephant", "Bus", "Engine"]);
    // An old reply that used "shot" for what is seen still gets its visual.
    const old = intakeFilmIntent(JSON.stringify({ ...raw, beats: [{ id: "b01", narration: "A line.", shot: "A wide valley at sunset" }] })).intent!;
    expect(old.beats[0]!.visual).toBe("A wide valley at sunset");
    expect(old.beats[0]!.shot).toBeUndefined();
  });
});

describe("F8 gate: six reference-topic briefs side by side", () => {
  const ids = briefs.filter((b) => b.kind === "reference-topic").map((b) => b.id);

  it("has a full intent for every reference-topic brief", () => {
    expect(ids).toHaveLength(6);
    expect(Object.keys(refs).sort()).toEqual([...ids].sort());
  });

  for (const id of ids) {
    it(`${id} scores at least 11/12 with clean framing and no lint error`, () => {
      const film = filmOf(id);
      const score = scoreCinematic(film.scene, { focusByBeat: film.focusByBeat });
      const missed = score.points.filter((p) => !p.ok).map((p) => `${p.id}: ${p.detail}`);
      expect(score.total, missed.join("; ")).toBeGreaterThanOrEqual(11);
      expect(score.points.find((p) => p.id === "framing")!.ok, missed.join("; ")).toBe(true);
      expect(score.medianShotSec).toBeGreaterThanOrEqual(1.5);
      expect(score.medianShotSec).toBeLessThanOrEqual(3.2);
      // The plan's editing tempo: 25–40 cuts a minute.
      expect(score.shotsPerMinute).toBeGreaterThanOrEqual(25);
      expect(score.shotsPerMinute).toBeLessThanOrEqual(40);
      const brief = briefs.find((b) => b.id === id)!;
      expect(film.scene.canvasFormat).toBe(brief.aspect);
      const errors = runMathSafeZoneLinter(film.scene).diagnostics.filter((d) => d.severity === "error");
      expect(errors.map((d) => `${d.code}: ${d.message}`)).toEqual([]);
    }, 120_000);
  }

  it("uses the asked-for signature shots: binocular POV, keyhole POV, first person, worm's-eye", () => {
    const shotOf = (id: string, kf: string) => {
      const k = filmOf(id).scene.cameraTrack.find((x) => x.id === kf);
      return k?.framing.kind === "preset" ? k.framing : undefined;
    };
    expect(shotOf("ref-locomotive-valley", "cam-b02")).toMatchObject({ shot: "pov", mask: "binocular", fromId: "girl" });
    expect(shotOf("ref-blizzard-expedition", "cam-b02")).toMatchObject({ shot: "pov", mask: "binocular" });
    expect(shotOf("ref-ancient-city", "cam-b06")).toMatchObject({ shot: "pov", mask: "keyhole" });
    expect(shotOf("ref-engine-xray", "cam-b10")).toMatchObject({ shot: "first_person" });
    expect(shotOf("ref-locomotive-valley", "cam-b04")).toMatchObject({ shot: "worm_eye", move: "tilt_up" });
  });

  it("evaluates the new camera language: POV outside the onlooker, crash zoom, rack focus, cut effects", () => {
    const loco = filmOf("ref-locomotive-valley").scene;
    const wm = buildPacedWordMap(loco);
    const at = (s: SceneDocumentV1, kfId: string) => resolveTimeAnchor(s.cameraTrack.find((k) => k.id === kfId)!.at, buildPacedWordMap(s)).sec;
    // POV: the lens sits just outside the girl's head, with the binocular mask.
    const t = at(loco, "cam-b02") + 0.5;
    const pov = poseAt(loco, t);
    expect(pov.mask).toBe("binocular");
    const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(loco, wm, t);
    const girl = solveActPlacements(loco, activeAct, actLocalSec).entities.get("girl")!;
    expect(girl.worldBox.containsPoint(pov.position)).toBe(false);
    // At her eyes, or (a subject too big to take in) stepped back over her shoulder.
    expect(girl.worldBox.distanceToPoint(pov.position)).toBeLessThan(8);
    expect(pov.position.y).toBeGreaterThan(girl.worldBox.min.y + (girl.worldBox.max.y - girl.worldBox.min.y) * 0.6);

    // Crash zoom: the lens narrows fast in the first fifth of the shot.
    const all = [...directed.values()].map((f) => f.scene);
    const withMove = (move: string) => {
      for (const s of all) {
        const k = s.cameraTrack.find((x) => x.framing.kind === "preset" && x.framing.move === move);
        if (k) return { s, k };
      }
      return undefined;
    };
    const crash = withMove("crash_zoom")!;
    expect(crash).toBeDefined();
    const c0 = at(crash.s, crash.k.id);
    expect(poseAt(crash.s, c0 + 0.9).fovDeg).toBeLessThan(poseAt(crash.s, c0 + 0.02).fovDeg * 0.8);

    // A whip cut swings and reports its window; a flash cut reports its own.
    const whip = loco.cameraTrack.find((k) => k.transition === "whip")!;
    const tw = at(loco, whip.id);
    expect(poseAt(loco, tw + 0.02).cutTransition?.kind).toBe("whip");
    expect(poseAt(loco, tw + 0.4).cutTransition).toBeUndefined();
    const flash = loco.cameraTrack.find((k) => k.transition === "flash")!;
    expect(poseAt(loco, at(loco, flash.id) + 0.1).cutTransition?.kind).toBe("flash");

    // Rack focus: focus starts on another thing and pulls to the subject.
    const racked = all.flatMap((s) => s.cameraTrack.filter((k) => k.framing.kind === "preset" && k.framing.rackFromId).map((k) => ({ s, k })))[0];
    if (racked && racked.k.framing.kind === "preset") {
      const r0 = at(racked.s, racked.k.id);
      const early = poseAt(racked.s, r0 + 0.1);
      expect(early.focusTargetIdA).toBe(racked.k.framing.rackFromId);
      expect(early.focusBlendAlpha ?? 0).toBeLessThan(0.2);
    }
  });

  it("gives each film a look, transition sounds and graphics of several kinds", () => {
    for (const id of ids) {
      const s = filmOf(id).scene;
      expect(s.look, id).toBeDefined();
      const kinds = new Set((s.hudTrack ?? []).map((w) => w.kind));
      expect(kinds.size, id).toBeGreaterThanOrEqual(4);
      const sfx = s.beats.flatMap((b) => b.sfxCues.map((c) => c.sfxId));
      if (s.cameraTrack.some((k) => k.transition === "whip")) expect(sfx, id).toContain("whoosh-fast");
    }
  });
});

describe("F8 effects read from words", () => {
  it("a burst of flame breaks nothing; snow that blasts is no explosion", async () => {
    const { physicsEventForBeat, vfxForBeat } = await import("../src/director/DirectorBrain.js");
    const b = (visual: string) => ({ id: "b01", narration: "x", speaker: "narrator", visual, function: "climax", focus: "jar", energy: "high" }) as Parameters<typeof physicsEventForBeat>[0];
    expect(physicsEventForBeat(b("The spark plug fires; a burst of flame pushes the piston"), "Spark plug")).toBeUndefined();
    expect(physicsEventForBeat(b("The jar bursts on the floor"), "Jar")).toBe("shatter");
    expect(vfxForBeat(b("Snow blasts across the frame"), "Sled").map((v) => v.vfx)).not.toContain("explosion_burst");
    expect(vfxForBeat(b("The barrel explodes in a fireball"), "Barrel").map((v) => v.vfx)).toContain("explosion_burst");
    expect(vfxForBeat(b("The torch flames flicker"), "Torch").map((v) => v.vfx)).toContain("fire_flames");
    expect(vfxForBeat(b("The treasure sparkles"), "Chest").map((v) => v.vfx)).toContain("sparkle_glints");
  });
});

describe("F8 weak shots found on the contact sheets", () => {
  it("a thing already on screen does not 'fall in' later (engine-xray: the piston drops in its cylinder)", () => {
    const film = filmOf("ref-engine-xray");
    const falls = film.scene.beats.flatMap((b) => b.propActions.filter((a) => a.motion === "fall"));
    expect(falls.map((a) => a.propId)).not.toContain("piston");
  });

  it("the framing gate sees a subject hidden until its fall", () => {
    const film = filmOf("ref-engine-xray");
    const scene = structuredClone(film.scene) as SceneDocumentV1;
    const b03 = scene.beats.find((b) => b.id === "b03")!;
    b03.propActions.push({ at: { kind: "word", beatId: "b03", wordIndex: 0, offsetSec: 0.2 }, propId: "piston", motion: "fall", durationSec: 2.4 } as never);
    const report = evaluateFraming(scene, { beatIds: new Set(["b01", "b02"]) });
    expect(report.issues.some((i) => i.code === "SUBJECT_OFFSCREEN")).toBe(true);
  });
});

describe("F8 space keeps the bodies' order of size", () => {
  it("the Sun is far bigger than the Earth, the Moon smaller (planet-scale)", async () => {
    const { celestialHeightM } = await import("../src/director/DirectorBrain.js");
    expect(celestialHeightM("The Sun")).toBeGreaterThan(celestialHeightM("Planet Earth")! * 4);
    expect(celestialHeightM("bulan")).toBeLessThan(celestialHeightM("bumi")!);
    expect(celestialHeightM("sunflower")).toBeNull();
    const film = filmOf("ref-planet-scale");
    const props = [...film.scene.props, ...film.scene.scenes.flatMap((s) => s.props)];
    const sun = props.find((p) => p.id === "sun")!;
    const earth = props.find((p) => p.id === "earth")!;
    expect(sun.scale).toBeGreaterThan(earth.scale * 2);
  });
});
