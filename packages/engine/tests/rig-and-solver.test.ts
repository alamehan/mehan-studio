import {
  buildEnvironmentWorld,
  DisposablePool,
  MehanRig,
  solveScenePlacements,
} from "../src/index.js";
import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import { cinema3dStylePack, whiteboxLabStylePack } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";

describe("@mehan-studio/engine — Speaker-Gated MehanRig, CSG Worlds & SocketSolver", () => {
  it("gates Life-Rig jaw motion strictly to the speaking actor (0.000 rad during narrator beats)", () => {
    const pool = new DisposablePool();
    const rig = new MehanRig({
      actorId: "hevesy",
      costumeId: "lab-coat-1940",
      bodyBuild: "regular",
      seed: 42,
      stylePack: cinema3dStylePack,
      pool,
    });

    // Narrator is speaking (isSpeakingThisActor = false) despite high audio RMS -> jaw MUST stay 0
    rig.evaluateAt({
      timeSec: 2.4,
      activeClip: "anxious_glance",
      clipLocalSec: 0.8,
      isSpeakingThisActor: false,
      speechRms01: 0.95,
    });
    expect(rig.jaw.rotation.x).toBe(0);

    // Now actor:hevesy speaks -> jaw opens deterministically
    rig.evaluateAt({
      timeSec: 2.4,
      activeClip: "anxious_glance",
      clipLocalSec: 0.8,
      isSpeakingThisActor: true,
      speechRms01: 0.8,
    });
    expect(rig.jaw.rotation.x).toBeGreaterThan(0.2);

    pool.disposeAll();
    expect(pool.size).toBe(0);
  });

  it("constructs all 5 environment builders (including CSG window & trench cutouts) and solves surface sockets cleanly", () => {
    const builders = [
      "interior_room",
      "exterior_trench",
      "exterior_road",
      "diorama_island",
      "whitebox_arena",
    ] as const;

    for (const builder of builders) {
      const pool = new DisposablePool();
      const env = buildEnvironmentWorld({
        environment: { builder, params: {}, lightMood: "daylight", timeOfDay01: 0.4 },
        stylePack: builder === "whitebox_arena" ? whiteboxLabStylePack : cinema3dStylePack,
        pool,
      });
      expect(env.root.children.length).toBeGreaterThan(0);
      expect(pool.size).toBeGreaterThan(0);
      pool.disposeAll();
      expect(pool.size).toBe(0);
    }

    // Verify surface placement places aqua-regia-jar cleanly atop wooden-workbench (y = 0.86m)
    const scene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "socket-test",
      storyGenre: "fiction",
      seed: 12,
      environment: { builder: "interior_room", lightMood: "tense_lab" },
      props: [
        {
          id: "bench",
          source: { type: "catalog", assetId: "wooden-workbench" },
          placement: { mode: "ground", x: 0, z: -1.2 },
        },
        {
          id: "jar",
          source: { type: "catalog", assetId: "aqua-regia-jar" },
          placement: { mode: "surface", targetId: "bench", align: "right" },
        },
      ],
      beats: [{ id: "b01", speaker: "narrator", rawScript: "A jar sits on the bench." }],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "macro_prop", subjectId: "jar" },
        },
      ],
      music: { stemPackId: "acoustic-tension-01" },
    });

    const solved = solveScenePlacements(scene);
    const bench = solved.entities.get("bench")!;
    const jar = solved.entities.get("jar")!;
    expect(bench.worldBox.max.y).toBeCloseTo(0.86, 4);
    expect(jar.worldBox.min.y).toBeCloseTo(0.86, 4);
  });
});
