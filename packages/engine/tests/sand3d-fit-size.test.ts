import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { solveScenePlacements } from "../src/placement/SocketSolver.js";
import { registerExternalGlbBytes, resolveSand3dRuntimeAssetId } from "../src/world/ArticulatedGlb.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const glb = new Uint8Array(readFileSync(path.join(here, "../../assets-core/glb/acoustic-guitar.glb")));

const sceneWith = (source: Record<string, unknown>) =>
  SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "fit-size",
    styleId: "cinema-3d",
    canvasFormat: "16:9",
    seed: 1,
    environment: { builder: "open_horizon", lightMood: "daylight" },
    cast: [],
    props: [{ id: "thing", source, placement: { mode: "ground", x: 0, z: 0 } }],
    beats: [{ id: "b01", speaker: "narrator", rawScript: "A thing." }],
    cameraTrack: [
      { id: "c1", at: { kind: "sec", sec: 0 }, framing: { kind: "preset", shot: "establishing_wide", subjectId: "thing" } },
    ],
    music: { stemPackId: "acoustic-tension-01" },
  });

describe("Sand3D model size", () => {
  const source = { type: "sand3d", query: "fit size probe" };
  registerExternalGlbBytes(resolveSand3dRuntimeAssetId(source), glb);
  const maxDim = (box: THREE.Box3) => {
    const s = box.getSize(new THREE.Vector3());
    return Math.max(s.x, s.y, s.z);
  };

  it("scales a fetched model to the size the shots were planned for", () => {
    for (const fit of [0.4, 2.5]) {
      const layout = solveScenePlacements(sceneWith({ ...source, fitMaxDimM: fit }));
      expect(maxDim(layout.entities.get("thing")!.worldBox)).toBeCloseTo(fit, 2);
    }
  });

  it("keeps the model's own size when no target is given", () => {
    const raw = maxDim(solveScenePlacements(sceneWith(source)).entities.get("thing")!.worldBox);
    const fitted = maxDim(solveScenePlacements(sceneWith({ ...source, fitMaxDimM: raw * 3 })).entities.get("thing")!.worldBox);
    expect(fitted).toBeCloseTo(raw * 3, 2);
  });
});
