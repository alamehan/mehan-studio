/**
 * F5 worlds and weather: the four new sets build a clear stage with scenery around it, and every
 * weather kind has its own particles (storm lightning, blizzard drift, fog and heat banks,
 * bubbles and caustics under water), all deterministic when seeking backwards.
 */
import { SceneDocumentV1Schema, type SceneDocumentV1 } from "@mehan-studio/schema";
import { cinema3dStylePack } from "@mehan-studio/styles";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { lightningFlashAt, StageAtmosphereFx } from "../src/fx/StageAtmosphereFx.js";
import { DisposablePool } from "../src/math/DeterministicRng.js";
import { solveScenePlacements } from "../src/placement/SocketSolver.js";
import { buildEnvironmentWorld, getEnvironmentStageZones } from "../src/world/KitbashCore.js";

type Env = SceneDocumentV1["environment"];

function scene(environment: Partial<Env>): SceneDocumentV1 {
  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "f5-weather",
    seed: 31,
    environment: { builder: "open_horizon", params: {}, lightMood: "daylight", timeOfDay01: 0.4, ...environment },
    cast: [{ id: "hero", displayName: "Hero", rigStyle: "alamehan", initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 0 } }],
    props: [],
    beats: [{ id: "b01", speaker: "narrator", rawScript: "Hello world." }],
    cameraTrack: [{ id: "cam1", at: { kind: "sec", sec: 0 }, framing: { kind: "preset", shot: "establishing_wide", subjectId: "hero", orbitDeg: 0, fovDeg: 38 } }],
    music: { stemPackId: "storybook-warm-01" },
  });
}

function count(root: THREE.Object3D, test: (o: THREE.Object3D) => boolean): number {
  let n = 0;
  root.traverse((o) => {
    if (test(o)) n += 1;
  });
  return n;
}

/** Nothing of the set stands on the stage ground near the origin (the action's room). */
function clearCentre(root: THREE.Object3D, radius: number): boolean {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  let clear = true;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    // Light shafts are air, not obstacles.
    if (o.parent?.name === "volumetric-god-rays" || (o.material as THREE.Material).transparent) return;
    box.setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    // Ground slabs and planes are large and flat: they are the floor, not an obstacle.
    if (size.y < 0.4 || size.x > 20 || size.z > 20) return;
    if (box.max.y > 0.3 && box.min.x < radius && box.max.x > -radius && box.min.z < radius && box.max.z > -radius) clear = false;
  });
  return clear;
}

describe("F5 sets", () => {
  for (const builder of ["underwater_reef", "space_void", "micro_world", "cross_section"] as const) {
    it(`${builder}: scenery around a clear stage, no leaks`, () => {
      const pool = new DisposablePool();
      const env = buildEnvironmentWorld({
        environment: { builder, params: {}, lightMood: "daylight", timeOfDay01: 0.4 },
        stylePack: cinema3dStylePack,
        pool,
      });
      expect(count(env.root, (o) => o instanceof THREE.Mesh)).toBeGreaterThan(3);
      expect(clearCentre(env.root, 3)).toBe(true);
      env.updateAt?.(1.5);
      const zones = getEnvironmentStageZones(builder);
      expect(zones.isIndoor).toBe(false);
      expect(zones.safeStageMaxX).toBeGreaterThan(6);
      pool.disposeAll();
      expect(pool.size).toBe(0);
    });
  }

  it("the cross-section's stage stays in front of the cut face", () => {
    expect(getEnvironmentStageZones("cross_section").safeStageMinZ).toBeGreaterThan(-4.6);
  });
});

describe("F5 weather", () => {
  const kinds: Array<[string, Partial<Env>]> = [
    ["storm", { weather: "storm", lightMood: "overcast_storm" }],
    ["blizzard", { weather: "blizzard", lightMood: "overcast_storm" }],
    ["fog", { weather: "fog", lightMood: "foggy_blue" }],
    ["heat", { weather: "heat" }],
    ["overcast", { weather: "overcast" }],
    ["underwater", { builder: "underwater_reef", lightMood: "foggy_blue" }],
    ["space", { builder: "space_void", lightMood: "practical_night" }],
  ];

  for (const [name, env] of kinds) {
    it(`${name}: builds, evaluates deterministically, disposes`, () => {
      const s = scene(env);
      const pool = new DisposablePool();
      const fx = new StageAtmosphereFx({ scene: s, layout: solveScenePlacements(s), pool });
      const snapshot = () => {
        const out: number[] = [];
        fx.root.traverse((o) => {
          const pos = (o as THREE.Points).geometry?.getAttribute?.("position") as THREE.BufferAttribute | undefined;
          if (o instanceof THREE.Points && pos) out.push(pos.getX(0), pos.getY(0), pos.getZ(0));
          if (o instanceof THREE.Sprite) out.push(o.position.x, o.position.y);
        });
        return out;
      };
      fx.evaluateAt(2.3);
      const a = snapshot();
      fx.evaluateAt(7.1);
      fx.evaluateAt(2.3);
      expect(snapshot()).toEqual(a);
      if (name === "storm") expect(count(fx.root, (o) => o instanceof THREE.DirectionalLight)).toBe(1);
      if (name === "fog" || name === "heat" || name === "blizzard") expect(count(fx.root, (o) => o instanceof THREE.Sprite)).toBeGreaterThan(10);
      if (name === "underwater") expect(count(fx.root, (o) => o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial)).toBe(1);
      pool.disposeAll();
      expect(pool.size).toBe(0);
    });
  }

  it("lightning strikes every few seconds, with dark between", () => {
    const samples = Array.from({ length: 2000 }, (_, i) => lightningFlashAt(i * 0.01, 31));
    expect(Math.max(...samples)).toBeGreaterThan(0.9);
    expect(samples.filter((v) => v > 0.35).length / samples.length).toBeLessThan(0.12);
  });

  it("blizzard snow crosses the frame sideways", () => {
    const s = scene({ weather: "blizzard" });
    const pool = new DisposablePool();
    const fx = new StageAtmosphereFx({ scene: s, layout: solveScenePlacements(s), pool });
    const xs = (t: number) => {
      fx.evaluateAt(t);
      let pts: THREE.Points | null = null;
      fx.root.traverse((o) => {
        if (o instanceof THREE.Points && (o.geometry.getAttribute("position") as THREE.BufferAttribute).count > 500) pts = o;
      });
      const pos = (pts as unknown as THREE.Points).geometry.getAttribute("position") as THREE.BufferAttribute;
      return pos.getX(3);
    };
    const moved = Math.abs(xs(0.5) - xs(0.0));
    expect(moved).toBeGreaterThan(1);
    pool.disposeAll();
  });
});
