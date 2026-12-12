import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { findCatalogProp } from "@mehan-studio/assets-core";
import { getActWallBoxes, roomInteriorBounds } from "@mehan-studio/engine";
import type { FilmIntentV2 } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { directorViewOfIntent } from "../src/intent/FilmIntentVersions.js";
import { buildPacedWordMap, evaluateFraming } from "../src/qa/FramingGate.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;
const intentOf = (id: string, aspect: "16:9" | "9:16"): FilmIntentV2 =>
  directorViewOfIntent(intakeFilmIntent({ ...(corpus[id] as object), aspect }).intent!).intent;

const TIGHT = new Set(["macro_prop", "low_angle_close_up", "top_down", "isometric_telephoto"]);

describe("Director shot rules", () => {
  it("frames well at any speaking pace, in both aspects", () => {
    for (const [id, aspect] of [["lab-night", "9:16"], ["rainy-street", "9:16"], ["candle-interior", "16:9"]] as const) {
      const intent = intentOf(id, aspect);
      const film = directFilm(intent, { slug: id });
      for (const spw of [0.28, 0.36, 0.42]) {
        const r = evaluateFraming(film.scene, { focusByBeat: film.focusByBeat, wordMap: buildPacedWordMap(film.scene, spw) });
        expect(r.issues.filter((i) => i.severity === "fail").map((i) => `${id} ${aspect} @${spw}: ${i.code} ${i.message}`)).toEqual([]);
      }
    }
  });

  it("gives every beat its own keyframe and never shoots a stand-in tight", () => {
    for (const id of Object.keys(corpus)) {
      const intent = intentOf(id, "16:9");
      const { scene } = directFilm(intent, { slug: id });
      expect(new Set(scene.cameraTrack.map((k) => (k.at.kind === "word" ? k.at.beatId : "")))).toEqual(new Set(intent.beats.map((b) => b.id)));
      // A fetched (sand3d) prop is planned with a stand-in; the carrier the Director adds is exact.
      const props = (scene.scenes ?? [scene]).flatMap((a) => a.props);
      const standIns = new Set(props.filter((p) => p.source.type === "sand3d").map((p) => p.id));
      for (const k of scene.cameraTrack) {
        if (k.framing.kind === "preset" && standIns.has(k.framing.subjectId)) expect(TIGHT.has(k.framing.shot), `${id} ${k.id}`).toBe(false);
      }
    }
  });

  it("sizes a fetched model to the stand-in the shots were planned with", () => {
    // A prop nobody has modelled yet (no Noun Kit recipe) is fetched from Sand3D.
    const base = intentOf("rainy-street", "16:9");
    const intent = { ...base, props: [...base.props, { ...base.props[0]!, id: "gyro", name: "Brass gyroscope", importance: "support" as const }] };
    const { scene } = directFilm(intent, { slug: "rainy" });
    const fetched = (scene.scenes ?? [scene]).flatMap((a) => a.props).filter((p) => p.source.type === "sand3d");
    expect(fetched.length).toBeGreaterThan(0);
    for (const p of fetched) {
      if (p.source.type !== "sand3d") continue;
      const standIn = findCatalogProp(p.source.fallbackAssetId!)!;
      expect(p.source.fitMaxDimM).toBeCloseTo(Math.max(...standIn.dimensions), 2);
    }
  });
});

describe("Room bounds", () => {
  it("keeps the camera inside an interior's walls, open to the front", () => {
    const walls = getActWallBoxes({
      builder: "kitchen_interior",
      lightMood: "daylight",
      worldKit: { interiorFinish: { enabled: true, roomSize: [8, 3, 6] } },
    } as never);
    const room = roomInteriorBounds(walls)!;
    expect(room.minX).toBeGreaterThan(-4.2);
    expect(room.maxX).toBeLessThan(4.2);
    expect(room.minZ).toBeGreaterThan(-3.2);
    expect(room.maxZ).toBeGreaterThan(3);
    expect(roomInteriorBounds([])).toBeNull();
  });
});
