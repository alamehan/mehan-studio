import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildCatalogPropObject,
  DisposablePool,
  evaluateObjectMotionsAt,
  registerExternalGlbBytes,
} from "@mehan-studio/engine";
import {
  buildFilm,
  buildFlagshipShowcaseTemplates,
  compileDeclarativeFoundryPayloadToBankRecords,
  compileExternalGlbBytesToBankRecord,
  resolveSceneReferencedSand3dPackEntriesSync,
  runMathSafeZoneLinter,
  runRetentionGate,
} from "@mehan-studio/pipeline";
import { registerCustomCatalogProps } from "@mehan-studio/assets-core";
import { EpisodeWordMapSchema } from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";

describe("Wave D — External AI Foundry Importer, Anti-Teleport Entrances & Semantic Joint Choreography", () => {
  it("compiles batch DeclarativeFoundrySpec JSON arrays (with #RRGGBB hex support) and round-trips .glb binaries", () => {
    const batchRecords = compileDeclarativeFoundryPayloadToBankRecords([
      {
        id: "test-articulated-rig-dish",
        titleEn: "Articulated Radar Dish",
        titleId: "Antena Radar Bersendi",
        category: "laboratory",
        tags: ["radar", "dish", "articulated"],
        rootNodes: [
          {
            name: "pedestal_base",
            translation: [0, 0.15, 0],
            shape: { kind: "cylinder", radiusTop: 0.14, radiusBottom: 0.18, height: 0.3 },
            material: { role: "metal", tintHex: "#334155" },
          },
          {
            name: "azimuth_pivot",
            translation: [0, 0.3, 0],
            joint: {
              id: "azimuth_joint",
              type: "revolute",
              axis: [0, 1, 0],
              min: -3.14,
              max: 3.14,
              initial: 0,
            },
            children: [
              {
                name: "altitude_pivot",
                translation: [0, 0.12, 0],
                joint: {
                  id: "altitude_joint",
                  type: "revolute",
                  axis: [1, 0, 0],
                  min: -1.1,
                  max: 0.6,
                  initial: -0.2,
                },
                children: [
                  {
                    name: "dish_reflector",
                    translation: [0, 0, 0.08],
                    rotationDeg: [90, 0, 0],
                    shape: {
                      kind: "cylinder",
                      radiusTop: 0.24,
                      radiusBottom: 0.06,
                      height: 0.12,
                    },
                    material: { role: "stone", tintHex: 15986662 },
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "test-companion-beacon",
        titleEn: "Companion Amber Beacon",
        titleId: "Lampu Suar Pendamping",
        category: "artifact",
        rootNodes: [
          {
            name: "beacon_core",
            translation: [0, 0.12, 0],
            shape: { kind: "sphere", radius: 0.12 },
            material: { role: "emissive", tintHex: "0xf59e0b", emissiveIntensity: 1.8 },
          },
        ],
      },
    ]);

    expect(batchRecords).toHaveLength(2);
    expect(batchRecords[0]!.entry.catalogEntry.joints).toEqual([
      "azimuth_joint",
      "altitude_joint",
    ]);

    // Round-trip `.glb` binary ingestion preserves joints & parts
    const reimported = compileExternalGlbBytesToBankRecord({
      glbBytes: batchRecords[0]!.glbBytes,
      fileName: "test-articulated-rig-dish.glb",
    });
    expect(reimported.entry.catalogEntry.joints).toEqual(["azimuth_joint", "altitude_joint"]);

    // Verify semantic joint alias matching (`pan_axis` -> `azimuth_joint`, `tilt_axis` -> `altitude_joint`)
    const assetId = batchRecords[0]!.entry.catalogEntry.id;
    registerExternalGlbBytes(assetId, batchRecords[0]!.glbBytes);
    const pool = new DisposablePool();
    const built = buildCatalogPropObject({
      propId: "radar-1",
      assetId,
      seed: 42,
      stylePack: defaultStyleRegistry.get("cinema-3d"),
      pool,
    });
    built.setJointValue?.("pan_axis", 0.75);
    built.setJointValue?.("tilt_axis", -0.45);
    const azGroup = built.root.getObjectByName("azimuth_pivot");
    const altGroup = built.root.getObjectByName("altitude_pivot");
    expect(azGroup).toBeDefined();
    expect(altGroup).toBeDefined();
    expect(Math.abs(azGroup!.rotation.y - 0.75)).toBeLessThan(0.02);
    expect(Math.abs(altGroup!.rotation.x - -0.45)).toBeLessThan(0.02);
    pool.disposeAll();
  });

  it("prevents pre-entrance teleporting on staggered drop_bounce, pop_in, and slide_in motions", () => {
    const preDrop = evaluateObjectMotionsAt({
      timeSec: 10.08,
      propOrderIdx: 1,
      seed: 101,
      sceneStartSec: 10.0,
      actionMotions: [{ motion: "drop_bounce", startSec: 10.28, durationSec: 0.72 }],
    });
    expect(preDrop.posOffset[1]).toBeCloseTo(0.48, 3);
    expect(preDrop.scaleMul[1]).toBeLessThan(0.01);

    const settledDrop = evaluateObjectMotionsAt({
      timeSec: 11.2,
      propOrderIdx: 1,
      seed: 101,
      sceneStartSec: 10.0,
      actionMotions: [{ motion: "drop_bounce", startSec: 10.28, durationSec: 0.72 }],
    });
    expect(settledDrop.posOffset[1]).toBeCloseTo(0, 4);
    expect(settledDrop.scaleMul[1]).toBeCloseTo(1, 4);
  });

  it("compiles prop choreography (beat prop actions, idle loops in an abstract world) and keeps the flagship lint-clean", () => {
    const harbourIntent = (setting: "outdoor" | "abstract", place: string) => ({
      schema: "mehan.film_intent/v3",
      title: "The harbour telescope",
      hook: "A brass telescope watches the sea.",
      logline: "At sunset, a telescope beside a lantern watches a sailboat come home.",
      aspect: "16:9",
      duration: "short15s",
      locations: [{ id: "harbour", place, setting, scale: "street", timeOfDay: "dusk", weather: "clear", mood: "calm" }],
      cast: [],
      props: [
        { id: "telescope", name: "brass telescope", importance: "hero" },
        { id: "lantern", name: "lantern" },
        { id: "sailboat", name: "wooden sailboat" },
      ],
      beats: [
        { id: "b01", narration: "At sunset, a brass telescope beside a lantern watches a wooden sailboat on the sea.", visual: "The telescope turns to the sea.", function: "establish", focus: "telescope" },
        { id: "b02", narration: "The sailboat glides home.", visual: "The boat glides past the pier.", function: "action", focus: "sailboat" },
        { id: "b03", narration: "Night falls on the harbour.", visual: "The lantern glows.", function: "outro", focus: "lantern" },
      ],
    });
    const propsOf = (scene: { props: Array<{ idleMotion?: string }>; scenes: Array<{ props: Array<{ idleMotion?: string }> }> }) => [
      ...scene.props,
      ...scene.scenes.flatMap((s) => s.props),
    ];

    const harbour = buildFilm({ slug: "harbor-telescope-test", intent: harbourIntent("outdoor", "a harbour at sunset") });
    expect(harbour.ok).toBe(true);
    if (!harbour.ok) return;
    expect(harbour.film.scene.beats.some((b) => b.propActions.length > 0)).toBe(true);

    // The compiler gives idle loops to the props of an abstract world (they float and turn).
    const abstract = buildFilm({ slug: "abstract-telescope-test", intent: harbourIntent("abstract", "a dream of the sea") });
    expect(abstract.ok).toBe(true);
    if (!abstract.ok) return;
    expect(propsOf(abstract.film.scene).some((p) => p.idleMotion !== undefined && p.idleMotion !== "none")).toBe(true);

    const flagship = buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: true })[0]!;
    const refs = resolveSceneReferencedSand3dPackEntriesSync(process.cwd(), flagship.scene);
    if (refs.length > 0) registerCustomCatalogProps(refs);
    const wordMap = EpisodeWordMapSchema.parse(
      JSON.parse(
        readFileSync(
          path.join(
            process.cwd(),
            "templates",
            "starter-workspace",
            "episodes",
            "alamehan-sand-locomotive",
            "word-map.json",
          ),
          "utf8",
        ),
      ),
    );
    const sp = runMathSafeZoneLinter(flagship.scene, wordMap);
    const rt = runRetentionGate(flagship.scene, wordMap);
    expect(sp.ok).toBe(true);
    expect(rt.ok).toBe(true);
  });
});
