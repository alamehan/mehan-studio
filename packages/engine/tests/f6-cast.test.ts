/**
 * F6 cast in the engine: crowds and herds of every species build as a handful of instanced draw
 * calls, move by their habit (march, graze, swim, fly) and seek exactly; object faces lip-sync;
 * emotes pop and fade; physics events follow gravity; the Character Kit's pieces build.
 */
import { CrowdSpeciesSchema, CrowdSpecSchema, type CrowdSpec } from "@mehan-studio/schema";
import { cinema3dStylePack } from "@mehan-studio/styles";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CrowdSystem, crowdPositionsAt } from "../src/fx/CrowdSystem.js";
import { speciesDef } from "../src/fx/CrowdSpecies.js";
import { emoteEnvelopeAt, ObjectFace, objectFaceShapeAt } from "../src/fx/ObjectFaces.js";
import { shardStateAt } from "../src/fx/PropMicroVfx.js";
import { DisposablePool } from "../src/math/DeterministicRng.js";
import { bouncingHeightAt, evaluateObjectMotionsAt, FALL_HEIGHT_M } from "../src/math/ObjectMotionEvaluator.js";
import { buildAccessoryGroup, KIT_ONLY_ACCESSORIES, measureHeadFit } from "../src/rig/AccessoryKit.js";

const crowd = (extra: Partial<CrowdSpec> & Pick<CrowdSpec, "species">): CrowdSpec =>
  CrowdSpecSchema.parse({ id: "c", count: 24, area: { x: 0, z: -7, width: 14, depth: 5 }, ...extra });

function meshes(root: THREE.Object3D): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) out.push(o as THREE.InstancedMesh);
  });
  return out;
}

describe("F6 crowds and animals", () => {
  it("every species builds: one instanced mesh per body part (plus its ink), all figures in each", () => {
    for (const species of CrowdSpeciesSchema.options) {
      const pool = new DisposablePool();
      const sys = new CrowdSystem({ crowds: [crowd({ species, count: 12 })], pool });
      sys.evaluateAt(1.3);
      const ms = meshes(sys.root);
      const parts = speciesDef(species).parts.length;
      expect(ms.length, species).toBeGreaterThanOrEqual(parts);
      expect(ms.length, species).toBeLessThanOrEqual(parts * 2);
      for (const m of ms) expect(m.count, species).toBe(12);
      // Somewhere sensible: within the area (fliers and swimmers above the ground).
      const p = new THREE.Vector3();
      const m0 = ms[0]!;
      for (let i = 0; i < 12; i += 1) {
        p.setFromMatrixPosition(new THREE.Matrix4().fromArray(m0.instanceMatrix.array as Float32Array, i * 16));
        expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), species).toBe(true);
      }
      pool.disposeAll();
    }
  });

  it("marchers cross the set and wrap round; grazers stay near their place; seeking back is exact", () => {
    const march = crowd({ species: "person", count: 40, formation: "march", activity: "walk", facingDeg: 90 });
    const a = crowdPositionsAt(march, 2);
    const b = crowdPositionsAt(march, 3);
    const moved = a.map((p, i) => Math.hypot(p[0] - b[i]![0], p[2] - b[i]![2]));
    expect(moved.filter((d) => d > 0.3).length).toBeGreaterThan(30);
    for (const p of crowdPositionsAt(march, 50)) expect(Math.abs(p[0])).toBeLessThanOrEqual(7 + 1e-6);
    expect(crowdPositionsAt(march, 2)).toEqual(a);

    const herd = crowd({ species: "cow", count: 10, activity: "graze", formation: "scatter" });
    const h0 = crowdPositionsAt(herd, 0);
    const h1 = crowdPositionsAt(herd, 20);
    for (let i = 0; i < 10; i += 1) expect(Math.hypot(h0[i]![0] - h1[i]![0], h0[i]![2] - h1[i]![2])).toBeLessThan(1.5);
  });

  it("fish swim and birds fly above the ground; ants keep to it", () => {
    const fish = crowdPositionsAt(crowd({ species: "fish", count: 30, activity: "swim", formation: "swarm" }), 4);
    expect(Math.min(...fish.map((p) => p[1]))).toBeGreaterThan(0.2);
    const birds = crowdPositionsAt(crowd({ species: "bird", count: 20, activity: "fly", formation: "swarm" }), 4);
    expect(Math.min(...birds.map((p) => p[1]))).toBeGreaterThan(2);
    const ants = crowdPositionsAt(crowd({ species: "ant", count: 20, activity: "walk", formation: "line", facingDeg: 90 }), 4);
    expect(Math.max(...ants.map((p) => Math.abs(p[1])))).toBeLessThan(1e-6);
  });

  it("200 people pose in a few milliseconds a frame (the 30 fps budget is 33 ms)", () => {
    const pool = new DisposablePool();
    const sys = new CrowdSystem({ crowds: [crowd({ species: "person", count: 200, formation: "rows", activity: "cheer", accessory: "helmet", area: { x: 0, z: -9, width: 20, depth: 10 } })], pool });
    expect(sys.figureCount).toBe(200);
    // Draw calls do not grow with the count: one per part and its ink.
    expect(meshes(sys.root).length).toBeLessThanOrEqual(speciesDef("person", "helmet").parts.length * 2);
    sys.evaluateAt(0);
    const t0 = performance.now();
    for (let f = 0; f < 30; f += 1) sys.evaluateAt(f / 30);
    const perFrame = (performance.now() - t0) / 30;
    expect(perFrame).toBeLessThan(8);
    pool.disposeAll();
  });
});

describe("F6 faces on objects and emotes", () => {
  it("the mouth opens with the voice only while its character speaks; eyes blink now and then", () => {
    const quiet = objectFaceShapeAt({ timeSec: 1, speaking: false, rms01: 0.9, expression: "happy" }, 3);
    const loud = objectFaceShapeAt({ timeSec: 1, speaking: true, rms01: 0.9, expression: "happy" }, 3);
    const soft = objectFaceShapeAt({ timeSec: 1, speaking: true, rms01: 0.1, expression: "happy" }, 3);
    expect(quiet.mouthOpen).toBe(0);
    expect(loud.mouthOpen).toBeGreaterThan(soft.mouthOpen);
    const lids = Array.from({ length: 400 }, (_, i) => objectFaceShapeAt({ timeSec: i * 0.02, speaking: false, rms01: 0, expression: "neutral" }, 3).lid);
    expect(Math.max(...lids)).toBeGreaterThan(0.9);
    expect(lids.filter((l) => l < 0.1).length).toBeGreaterThan(300);
    expect(objectFaceShapeAt({ timeSec: 2, speaking: false, rms01: 0, expression: "surprised" }, 3).mouthOpen).toBeGreaterThan(0.3);

    const pool = new DisposablePool();
    const face = new ObjectFace({ pool, width: 0.6, height: 1.8, depthZ: 0.2, centreY: 1.2, seed: 3 });
    face.evaluate({ timeSec: 1, speaking: true, rms01: 0.8, expression: "happy" });
    expect(face.root.children.length).toBeGreaterThan(6);
    expect(face.root.position.z).toBeGreaterThan(0.2);
    pool.disposeAll();
  });

  it("an emote pops, holds and fades within about two seconds", () => {
    expect(emoteEnvelopeAt(-0.1).opacity).toBe(0);
    expect(emoteEnvelopeAt(0.3).scale).toBeGreaterThan(1);
    expect(emoteEnvelopeAt(1).opacity).toBe(1);
    expect(emoteEnvelopeAt(1.8).opacity).toBeLessThan(1);
    expect(emoteEnvelopeAt(2.1).opacity).toBe(0);
  });
});

describe("F6 physics events", () => {
  it("a fall lands when gravity says, bounces lower each time, then rests", () => {
    const tLand = Math.sqrt((2 * FALL_HEIGHT_M) / 9.81);
    expect(bouncingHeightAt(tLand - 0.01, 0, FALL_HEIGHT_M, 0.36).impacts).toBe(0);
    expect(bouncingHeightAt(tLand + 0.01, 0, FALL_HEIGHT_M, 0.36).impacts).toBe(1);
    const peak1 = Math.max(...Array.from({ length: 100 }, (_, i) => bouncingHeightAt(tLand + i * 0.006, 0, FALL_HEIGHT_M, 0.36).y));
    expect(peak1).toBeLessThan(FALL_HEIGHT_M * 0.36 * 0.36 + 0.02);
    expect(bouncingHeightAt(6, 0, FALL_HEIGHT_M, 0.36).y).toBe(0);
  });

  it("a falling object is not there before its moment; a shattered one is gone after it", () => {
    const fall = [{ motion: "fall" as const, startSec: 5, durationSec: 2.4 }];
    expect(evaluateObjectMotionsAt({ timeSec: 4, propOrderIdx: 0, seed: 1, actionMotions: fall, sceneStartSec: 0 }).scaleMul[1]).toBeLessThan(0.01);
    expect(evaluateObjectMotionsAt({ timeSec: 5.2, propOrderIdx: 0, seed: 1, actionMotions: fall, sceneStartSec: 0 }).posOffset[1]).toBeGreaterThan(1.5);
    expect(evaluateObjectMotionsAt({ timeSec: 9, propOrderIdx: 0, seed: 1, actionMotions: fall, sceneStartSec: 0 }).posOffset[1]).toBe(0);
    const shatter = [{ motion: "shatter" as const, startSec: 2, durationSec: 3 }];
    expect(evaluateObjectMotionsAt({ timeSec: 1.9, propOrderIdx: 0, seed: 1, actionMotions: shatter }).scaleMul[0]).toBe(1);
    expect(evaluateObjectMotionsAt({ timeSec: 2.5, propOrderIdx: 0, seed: 1, actionMotions: shatter }).scaleMul[0]).toBeLessThan(0.01);
  });

  it("shards fly out, land and lie still on the ground; the same time gives the same shard", () => {
    const dims: [number, number, number] = [0.4, 0.6, 0.4];
    const early = shardStateAt(3, 0.15, 9, dims);
    const late = shardStateAt(3, 4, 9, dims);
    expect(early.position[1]).toBeGreaterThan(0.1);
    expect(late.position[1]).toBeCloseTo(0.03, 5);
    expect(shardStateAt(3, 4, 9, dims)).toEqual(late);
    expect(Math.hypot(late.position[0], late.position[2])).toBeGreaterThan(0.2);
  });
});

describe("F6 Character Kit", () => {
  it("hats sit on top of the hair, not inside it", () => {
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8));
    skull.position.set(0, 0.2, 0);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8));
    hair.position.set(0, 0.27, -0.02);
    head.add(skull, hair);
    const fit = measureHeadFit(head, { centre: [0, 0.2, 0], radius: 0.18 });
    expect(fit.topY).toBeCloseTo(0.51, 2);
    expect(fit.hairRadius).toBeGreaterThan(0.2);
    const pool = new DisposablePool();
    const crown = buildAccessoryGroup("crown", { pool, stylePack: cinema3dStylePack, accentHex: 0, fit })!;
    head.add(crown);
    const box = new THREE.Box3().setFromObject(crown);
    expect(box.max.y).toBeGreaterThan(fit.topY + 0.05);
    expect(box.min.y).toBeGreaterThan(fit.topY - 0.2);
    pool.disposeAll();
  });

  it("every kit accessory builds on a head", () => {
    for (const acc of KIT_ONLY_ACCESSORIES) {
      const pool = new DisposablePool();
      const g = buildAccessoryGroup(acc, { pool, stylePack: cinema3dStylePack, accentHex: 0xb91c1c });
      expect(g, acc).not.toBeNull();
      expect(g!.children.length, acc).toBeGreaterThan(0);
      pool.disposeAll();
    }
  });
});
