import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { narrationPhraseStarts, directFilm, vfxForBeat } from "../src/director/DirectorBrain.js";
import { importBvhMocap, parseBvh } from "../src/foundry/BvhMocapImporter.js";
import { normalizeExternalGlb } from "../src/foundry/CustomAssetFoundry.js";
import { intentToWorldKit, resolveIntentFoliage } from "../src/intent/FilmIntentCompat.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { directorViewOfIntent } from "../src/intent/FilmIntentVersions.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<
  string,
  unknown
>;
const intentOf = (id: string, aspect: "16:9" | "9:16" = "16:9") =>
  directorViewOfIntent(intakeFilmIntent({ ...(corpus[id] as object), aspect }).intent!).intent;

describe("P4 density: outdoor scatter from the intent", () => {
  it("dresses natural outdoor places and leaves built or abstract ones alone", () => {
    const snow = intentToWorldKit(intentOf("snow-storm"), "snow-storm");
    expect(snow.foliage?.enabled).toBe(true);
    expect(snow.foliage?.palette).toBe("alpine_pine");
    expect(snow.foliage?.snowCover).toBe(true);
    expect(snow.foliage!.clearRadiusM).toBeGreaterThan(6);
    const autumn = intentToWorldKit(intentOf("autumn-field"), "autumn-field");
    expect(autumn.foliage?.palette).toBe("autumn_amber");
    expect(intentToWorldKit(intentOf("kitchen-day"), "kitchen-day").foliage).toBeUndefined();
    expect(intentToWorldKit(intentOf("macro-abstract"), "macro-abstract").foliage).toBeUndefined();
    expect(resolveIntentFoliage(intentOf("rainy-street"), "exterior_road")).toBeUndefined();
  });

  it("is deterministic per film", () => {
    const a = intentToWorldKit(intentOf("coast-dusk"), "coast-dusk").foliage;
    const b = intentToWorldKit(intentOf("coast-dusk"), "coast-dusk").foliage;
    expect(a).toEqual(b);
  });
});

describe("P4 acting: phrases, walk-ins and look variety", () => {
  it("splits narration into phrases at punctuation and every few words", () => {
    expect(narrationPhraseStarts("Short line.")).toEqual([0]);
    const starts = narrationPhraseStarts("When the stick bends, a thin glass vial snaps inside, and two liquids finally meet in the dark.");
    expect(starts[0]).toBe(0);
    expect(starts.length).toBeGreaterThanOrEqual(2);
    expect(starts.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < starts.length; i += 1) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(3);
  });

  it("acts long beats phrase by phrase with different gestures", () => {
    const film = directFilm(intentOf("snow-storm"), { slug: "snow-storm" });
    const multi = film.scene.beats.filter((b) => {
      const perActor = new Map<string, Set<string>>();
      for (const a of b.actions) perActor.set(a.actorId, (perActor.get(a.actorId) ?? new Set()).add(a.clip));
      return [...perActor.values()].some((s) => s.size >= 2);
    });
    expect(multi.length).toBeGreaterThan(0);
    // Look targets vary within the film (subject, partner, delivering forward).
    const looks = new Set(film.scene.beats.flatMap((b) => b.actions.map((a) => a.lookAtId ?? "")));
    expect(looks.size).toBeGreaterThanOrEqual(3);
  });

  it("walks the performer onto the mark when an act opens on an establishing beat", () => {
    let walks = 0;
    for (const id of Object.keys(corpus)) {
      const film = directFilm(intentOf(id), { slug: id });
      for (const act of film.scene.scenes) {
        for (const c of act.castPlacements) {
          if (!c.walkTo) continue;
          walks += 1;
          expect(c.placement.mode).toBe("ground");
          const p = c.placement as { x: number; z: number };
          const dist = Math.hypot(c.walkTo.x - p.x, c.walkTo.z - p.z);
          expect(dist).toBeGreaterThan(1);
          expect(dist).toBeLessThan(2.2);
          expect(c.walkTo.durationSec).toBeGreaterThan(0.8);
        }
      }
    }
    expect(walks).toBeGreaterThan(3);
  });
});

describe("P4 VFX cues from what the viewer sees", () => {
  const beat = (visual: string, fn: "explain" | "action" | "insert" = "explain", sfx?: string) => ({
    visual,
    function: fn,
    energy: "medium" as const,
    ...(sfx ? { sfx } : {}),
  });

  it("reads steam, smoke, sparks, dust, vibration and speed from the visual", () => {
    expect(vfxForBeat(beat("The kettle starts to steam"), "kettle").map((f) => f.vfx)).toContain("chimney_steam");
    expect(vfxForBeat(beat("A candle flickers", "insert"), "candle").map((f) => f.vfx)).toContain("smoke_ribbon");
    expect(vfxForBeat(beat("Sparks fly as the grinder bites"), "grinder").map((f) => f.vfx)).toContain("wheel_sparks");
    expect(vfxForBeat(beat("The crate slams onto the floor"), "crate").map((f) => f.vfx)).toContain("impact_dust");
    expect(vfxForBeat(beat("The washing machine starts", "action"), "washing machine").map((f) => f.vfx)).toContain("mechanical_vibrate");
    expect(vfxForBeat(beat("The cart races downhill"), "cart").map((f) => f.vfx)).toContain("speed_lines");
    expect(vfxForBeat(beat("Uap mengepul dari panci"), "panci").map((f) => f.vfx)).toContain("chimney_steam");
  });

  it("does not take a figure of speech for an effect", () => {
    expect(vfxForBeat(beat("Molecules pass a spark to the dye"), "glow stick")).toEqual([]);
    expect(vfxForBeat(beat("The baker smiles"), "bowl of dough")).toEqual([]);
  });

  it("puts the cue on a staged prop in the directed film", () => {
    const film = directFilm(intentOf("candle-interior"), { slug: "candle-interior" });
    const fx = film.scene.beats.flatMap((b) => b.propActions.filter((a) => a.vfx));
    expect(fx.length).toBeGreaterThan(0);
    const propIds = new Set(film.scene.scenes.flatMap((s) => s.props.map((p) => p.id)));
    for (const a of fx) expect(propIds.has(a.propId)).toBe(true);
  });
});

/** A glTF binary whose only mesh is a unit box, placed by the given node transform. */
function glbWithBox(node: Record<string, unknown>, min: number[], max: number[]): Uint8Array {
  const bin = new Uint8Array(36 * 3 * 4);
  const doc = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "body", mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 36, type: "VEC3", min, max }],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
    buffers: [{ byteLength: bin.byteLength }],
  };
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const pad = (4 - (json.byteLength % 4)) % 4;
  const out = new Uint8Array(20 + json.byteLength + pad + 8 + bin.byteLength);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.byteLength, true);
  dv.setUint32(12, json.byteLength + pad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  out.fill(0x20, 20 + json.byteLength, 20 + json.byteLength + pad);
  dv.setUint32(20 + json.byteLength + pad, bin.byteLength, true);
  dv.setUint32(24 + json.byteLength + pad, 0x004e4942, true);
  return out;
}

const readJson = (glb: Uint8Array) => {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + dv.getUint32(12, true))));
};

describe("P4 BYOA normalisation", () => {
  it("converts a centimetre model to metres and stands it on the floor, centred", () => {
    // 80 × 120 × 60 cm box, floating 30 cm up and 50 cm to the side.
    const src = glbWithBox({ translation: [50, 30, 0] }, [-40, 0, -30], [40, 120, 30]);
    const n = normalizeExternalGlb(src);
    expect(n.unitScale).toBe(0.01);
    expect(n.dimensions).toEqual([0.8, 1.2, 0.6]);
    const doc = readJson(n.glbBytes);
    const wrapper = doc.nodes[doc.scenes[0].nodes[0]];
    expect(wrapper.name).toBe("byoa_normalize");
    expect(wrapper.children).toEqual([0]);
    // (50 + 0) cm centre → −0.5 m; bottom at 30 cm → −0.3 m.
    expect(wrapper.translation[0]).toBeCloseTo(-0.5, 5);
    expect(wrapper.translation[1]).toBeCloseTo(-0.3, 5);
    expect(wrapper.translation[2]).toBeCloseTo(0, 5);
  });

  it("measures through node scale and turns a Z-up model upright", () => {
    const src = glbWithBox({ scale: [2, 2, 2] }, [-0.25, -0.25, 0], [0.25, 0.25, 0.9]);
    const flat = normalizeExternalGlb(src);
    expect(flat.unitScale).toBe(1);
    expect(flat.dimensions).toEqual([1, 1, 1.8]);
    const upright = normalizeExternalGlb(src, { upAxis: "z" });
    expect(upright.dimensions[1]).toBeCloseTo(1.8, 4);
  });

  it("leaves a model that already follows the conventions byte-identical", () => {
    const src = glbWithBox({}, [-0.5, 0, -0.5], [0.5, 1, 0.5]);
    const n = normalizeExternalGlb(src);
    expect(Buffer.from(n.glbBytes).equals(Buffer.from(src))).toBe(true);
  });

  it("scales to a requested height", () => {
    const n = normalizeExternalGlb(glbWithBox({}, [-1, 0, -1], [1, 4, 1]), { targetHeightM: 1.6 });
    expect(n.dimensions[1]).toBeCloseTo(1.6, 4);
  });
});

/** Mixamo-style skeleton in centimetres; channels: hips 6, every other joint 3 (Z X Y). */
const BVH_HEAD = `HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0 10 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Spine2
    {
      OFFSET 0 30 0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT Neck
      {
        OFFSET 0 12 0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT Head
        {
          OFFSET 0 8 0
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET 0 18 0
          }
        }
      }
      JOINT LeftShoulder
      {
        OFFSET 6 8 0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftArm
        {
          OFFSET 12 0 0
          CHANNELS 3 Zrotation Xrotation Yrotation
          JOINT LeftForeArm
          {
            OFFSET 0 -28 0
            CHANNELS 3 Zrotation Xrotation Yrotation
            JOINT LeftHand
            {
              OFFSET 0 -25 0
              CHANNELS 3 Zrotation Xrotation Yrotation
              End Site
              {
                OFFSET 0 -8 0
              }
            }
          }
        }
      }
      JOINT RightShoulder
      {
        OFFSET -6 8 0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT RightArm
        {
          OFFSET -12 0 0
          CHANNELS 3 Zrotation Xrotation Yrotation
          JOINT RightForeArm
          {
            OFFSET 0 -28 0
            CHANNELS 3 Zrotation Xrotation Yrotation
            JOINT RightHand
            {
              OFFSET 0 -25 0
              CHANNELS 3 Zrotation Xrotation Yrotation
              End Site
              {
                OFFSET 0 -8 0
              }
            }
          }
        }
      }
    }
  }
  JOINT LeftUpLeg
  {
    OFFSET 10 0 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT LeftLeg
    {
      OFFSET 0 -45 0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftFoot
      {
        OFFSET 0 -45 0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0 0 15
        }
      }
    }
  }
  JOINT RightUpLeg
  {
    OFFSET -10 0 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT RightLeg
    {
      OFFSET 0 -45 0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightFoot
      {
        OFFSET 0 -45 0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0 0 15
        }
      }
    }
  }
}
`;
// Joint order: Hips Spine Spine2 Neck Head LShoulder LArm LForeArm LHand RShoulder RArm RForeArm RHand LUpLeg LLeg LFoot RUpLeg RLeg RFoot
const JOINTS = ["Hips", "Spine", "Spine2", "Neck", "Head", "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand", "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot"];
function frame(pose: Partial<Record<string, [number, number, number]>>, hips: [number, number, number] = [0, 90, 0]): string {
  const vals: number[] = [...hips];
  for (const j of JOINTS) vals.push(...(pose[j] ?? [0, 0, 0])); // Z X Y degrees
  return vals.join(" ");
}

describe("P4 BVH mocap import", () => {
  // Frame 0 rest; 1 left arm raised forward (X −90°); 2 left knee bent 90°; 3 head turned 30° left; 4 hips 50 cm forward.
  const frames = [
    frame({}),
    frame({ LeftArm: [0, -90, 0] }),
    frame({ LeftLeg: [0, 90, 0] }),
    frame({ Head: [0, 0, 30] }),
    frame({}, [0, 90, 50]),
  ];
  const text = `${BVH_HEAD}MOTION\nFrames: ${frames.length}\nFrame Time: 0.5\n${frames.join("\n")}\n`;

  it("parses the hierarchy and motion", () => {
    const bvh = parseBvh(text);
    expect(bvh.joints.length).toBe(JOINTS.length);
    expect(bvh.frames.length).toBe(5);
    expect(bvh.frameTimeSec).toBe(0.5);
  });

  it("retargets measured joint angles onto the humanoid rig contract", () => {
    const r = importBvhMocap(text, { id: "mocap-test", sampleFps: 10, keepRootMotion: true });
    expect(r.missing).toEqual([]);
    expect(r.matched.l_upperarm).toBe("LeftArm");
    expect(r.clip.scope).toBe("humanoid");
    expect(r.clip.intent).toBe("exit");
    expect(r.rootTravelH).toBeGreaterThan(0.2);
    expect(importBvhMocap(text, { id: "mocap-in-place", sampleFps: 10 }).clip.tracks.some((t) => t.target === "root")).toBe(false);
    expect(r.clip.durationSec).toBe(2);
    const at = (joint: string, t: number) => {
      const tr = r.clip.tracks.find((x) => x.target === `joint:${joint}`)!;
      return tr.keys.find((k) => Math.abs(k[0] - t) < 1e-6)![1] as number;
    };
    // Rest: arms hang, legs straight, head forward.
    expect(at("shoulder_l_pitch", 0)).toBeCloseTo(0, 3);
    expect(at("knee_l_bend", 0)).toBeCloseTo(0, 3);
    expect(at("neck_yaw", 0)).toBeCloseTo(0, 3);
    // Left arm forward.
    expect(at("shoulder_l_pitch", 0.5)).toBeCloseTo(Math.PI / 2, 2);
    expect(at("shoulder_r_pitch", 0.5)).toBeCloseTo(0, 3);
    // Left knee bent, soles kept flat.
    expect(at("knee_l_bend", 1)).toBeCloseTo(Math.PI / 2, 2);
    expect(at("ankle_l_pitch", 1)).toBeGreaterThan(0);
    // Head turned toward the character's left.
    expect(at("neck_yaw", 1.5)).toBeCloseTo(Math.PI / 6, 2);
    // Hips travel forward (+Z) in body heights.
    const root = r.clip.tracks.find((x) => x.target === "root" && x.channel === "translate")!;
    const last = root.keys[root.keys.length - 1]![1] as [number, number, number];
    expect(last[2]).toBeGreaterThan(0.2);
    expect(Math.abs(last[0])).toBeLessThan(1e-3);
  });

  it("rejects files that are not BVH or have no limbs", () => {
    expect(() => parseBvh("hello world")).toThrow();
    const noLimbs = "HIERARCHY\nROOT Box\n{\n OFFSET 0 0 0\n CHANNELS 3 Xposition Yposition Zposition\n}\nMOTION\nFrames: 2\nFrame Time: 0.1\n0 0 0\n0 1 0\n";
    expect(() => importBvhMocap(noLimbs, { id: "box" })).toThrow(/arms or legs/);
  });
});
