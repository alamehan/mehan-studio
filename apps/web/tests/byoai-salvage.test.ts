import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { applySoftNoiseGate, runMicChainSelfTest } from "../src/audio/MicDspProcessor.js";
import {
  buildByoaiEpisodePrompt,
  salvageByoaiResponse,
} from "../src/handoff/byoaiSalvage.js";

function makeBaseScene() {
  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "nobel-aqua-regia",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "standard",
    styleId: "cinema-3d",
    seed: 1940,
    sources: [
      {
        claim: "De Hevesy dissolved Nobel medals in aqua regia in 1940.",
        title: "Nobel Foundation",
        urlOrCitation: "https://www.nobelprize.org/",
      },
      {
        claim: "Gold was precipitated back and recast in 1952.",
        title: "Royal Society of Chemistry",
        urlOrCitation: "https://www.rsc.org/",
      },
    ],
    environment: {
      builder: "interior_room",
      lightMood: "tense_lab",
      timeOfDay01: 0.35,
    },
    cast: [
      {
        id: "hevesy",
        costumeId: "lab-coat-1940",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.6, z: -0.2, yawDeg: 15 },
      },
    ],
    props: [
      {
        id: "jar",
        source: { type: "catalog", assetId: "aqua-regia-jar" },
        placement: { mode: "ground", x: 0.4, z: -0.8, yawDeg: 0 },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:hevesy",
        rawScript: "In [[1940|nineteen forty]] gold vanished into acid.",
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: {
          kind: "manual",
          position: [1.45, 1.72, 3.85],
          target: [0, 1.15, 0],
          fovDeg: 38,
        },
      },
    ],
    music: { stemPackId: "acoustic-tension-01" },
    userLockedPaths: ["cameraTrack.0.framing"],
  });
}

describe("Phase 5 — 6-Layer BYOAI JSON Salvage Engine & Mic DSP", () => {
  it("repairs markdown fences, prose, curly/inner quotes, comments, trailing commas & protects userLockedPaths (Layers 1, 2, 3 & 5)", () => {
    const base = makeBaseScene();

    const messyWebChatReply = [
      "Sure! Here is your upgraded scene.json with sharper pacing:",
      "```json",
      "{",
      '  // Upgraded hook beat with dramatic quote',
      '  “styleId”: “ink-storybook”,',
      '  "beats": [',
      "    {",
      '      "id": "b01",',
      '      "speaker": "actor:hevesy",',
      '      "rawScript": "He whispered "Hide the Nobel gold!" before soldiers arrived.",',
      "    },",
      "    {",
      '      "id": "b02",',
      '      "speaker": "narrator",',
      '      "rawScript": "Only [[HCl : HNO3|hydrochloric and nitric acid]] could dissolve it.",',
      "    },",
      "  ],",
      '  "cameraTrack": [',
      "    {",
      '      "id": "cam-01",',
      '      "at": { "kind": "sec", "sec": 0 },',
      '      "framing": { "kind": "preset", "shot": "establishing_wide", "subjectId": "hevesy" },',
      "    },",
      "  ],",
      "}",
      "```",
      "Let me know if you want another revision!",
    ].join("\n");

    const report = salvageByoaiResponse(messyWebChatReply, base);
    expect(report.ok).toBe(true);
    expect(report.salvagedScene).not.toBeNull();
    expect(report.appliedLayers).toContain("L1:strip-fences-and-prose");
    expect(report.appliedLayers).toContain("L2:normalize-quotes");
    expect(report.appliedLayers).toContain("L3:repair-commas-and-truncation");
    expect(report.appliedLayers).toContain("L5:preserve-user-locked-paths");

    // Style & 2 new beats applied cleanly
    expect(report.salvagedScene!.styleId).toBe("ink-storybook");
    expect(report.salvagedBeatCount).toBe(2);
    expect(report.salvagedScene!.beats[0]!.rawScript).toContain('"Hide the Nobel gold!"');

    // Layer 5 preserved user's locked manual camera coordinates instead of AI's preset overwrite!
    expect(report.protectedLockedPaths).toContain("cameraTrack.0.framing");
    expect(report.salvagedScene!.cameraTrack[0]!.framing).toEqual({
      kind: "manual",
      position: [1.45, 1.72, 3.85],
      target: [0, 1.15, 0],
      fovDeg: 38,
    });
  });

  it("closes truncated JSON tails when a free web AI hits token cutoff mid-object (Layer 3)", () => {
    const base = makeBaseScene();
    const truncatedReply = `{"styleId": "pixel-diorama", "beats": [{"id": "b01", "speaker": "narrator", "rawScript": "Cut off right before closing braces`;

    const report = salvageByoaiResponse(truncatedReply, base);
    expect(report.ok).toBe(true);
    expect(report.appliedLayers).toContain("L3:repair-commas-and-truncation");
    expect(report.salvagedScene!.styleId).toBe("pixel-diorama");
    expect(report.salvagedScene!.beats[0]!.rawScript).toBe(
      "Cut off right before closing braces",
    );
  });

  it("salvages valid beats individually when one beat has a schema violation (Layer 4)", () => {
    const base = makeBaseScene();
    const partialBadBeats = JSON.stringify({
      beats: [
        {
          id: "b01",
          speaker: "actor:hevesy",
          rawScript: "Valid opening beat survives cleanly.",
        },
        {
          id: "INVALID_ID_999",
          speaker: "actor:unknown_ghost",
          rawScript: "Malformed beat should be skipped without losing b01 and b02.",
        },
        {
          id: "b02",
          speaker: "narrator",
          rawScript: "Valid closing payoff beat also survives.",
        },
      ],
    });

    const report = salvageByoaiResponse(partialBadBeats, base);
    expect(report.ok).toBe(true);
    expect(report.appliedLayers).toContain("L4:per-beat-partial-salvage");
    expect(report.salvagedBeatCount).toBe(2);
    expect(report.droppedBeatIds).toEqual(["INVALID_ID_999"]);
    expect(report.salvagedScene!.beats.map((b) => b.id)).toEqual(["b01", "b02"]);
  });

  it("emits a concise line-numbered 1-click repair prompt on unsalvageable input (Layer 6)", () => {
    const base = makeBaseScene();
    const broken = "Here is an empty explanation with no JSON braces at all!";

    const report = salvageByoaiResponse(broken, base);
    expect(report.ok).toBe(false);
    expect(report.salvagedScene).toBeNull();
    expect(report.appliedLayers).toContain("L6:repair-prompt-generated");
    expect(report.repairPrompt).toContain("Context (lines");
    expect(report.repairPrompt).toContain("  1 |");
  });

  it("includes locked-path instructions in the 1-click BYOAI prompt builder", () => {
    const base = makeBaseScene();
    const prompt = buildByoaiEpisodePrompt(base, "Add dramatic pause", "id");
    expect(prompt).toContain("cameraTrack.0.framing");
    expect(prompt).toContain("Add dramatic pause");
  });

  it("handles tilde fences, inner dialogue quotes followed by commas/colons, inline // comments without trailing commas, and shortened locked arrays", () => {
    const base = SceneDocumentV1Schema.parse({
      ...makeBaseScene(),
      cameraTrack: [
        ...makeBaseScene().cameraTrack,
        {
          id: "cam-02",
          at: { kind: "sec", sec: 2.5 },
          framing: {
            kind: "manual",
            position: [-1.1, 1.6, 2.9],
            target: [0, 1.1, 0],
            fovDeg: 40,
          },
        },
      ],
      userLockedPaths: ["cameraTrack.1.framing"],
    });

    const trickyPaste = [
      "~~~jsonc",
      "{",
      '  "styleId": "whitebox-lab", // no comma problem before comment',
      '  "beats": [',
      "    {",
      '      "id": "b01",',
      '      "speaker": "actor:hevesy",',
      '      "rawScript": "He shouted "Run!", then pointed at "Warning": aqua regia." // inline comment without comma',
      "    }",
      "  ],",
      '  "cameraTrack": [',
      "    {",
      '      "id": "cam-01",',
      '      "at": { "kind": "sec", "sec": 0 },',
      '      "framing": { "kind": "preset", "shot": "establishing_wide", "subjectId": "hevesy" }',
      "    }",
      "  ]",
      "}",
      "~~~",
    ].join("\n");

    const report = salvageByoaiResponse(trickyPaste, base);
    expect(report.ok).toBe(true);
    expect(report.salvagedScene!.styleId).toBe("whitebox-lab");
    expect(report.salvagedScene!.beats[0]!.rawScript).toBe(
      'He shouted "Run!", then pointed at "Warning": aqua regia.',
    );
    expect(report.protectedLockedPaths).toContain("cameraTrack.1.framing");
    expect(report.salvagedScene!.cameraTrack[1]!.framing).toEqual({
      kind: "manual",
      position: [-1.1, 1.6, 2.9],
      target: [0, 1.1, 0],
      fovDeg: 40,
    });
  });

  it("merges partial single-beat BYOAI patches into multi-beat episodes without breaking b02 cameraTrack or music.climaxAt references", () => {
    const multiBeatBase = SceneDocumentV1Schema.parse({
      ...makeBaseScene(),
      beats: [
        ...makeBaseScene().beats,
        {
          id: "b02",
          speaker: "narrator",
          rawScript: "When soldiers searched the lab, only an orange jar remained.",
        },
      ],
      cameraTrack: [
        ...makeBaseScene().cameraTrack,
        {
          id: "cam-02",
          at: { kind: "word", beatId: "b02", wordIndex: 2 },
          framing: { kind: "preset", shot: "macro_prop", subjectId: "jar" },
        },
      ],
      music: {
        stemPackId: "acoustic-tension-01",
        climaxAt: { kind: "word", beatId: "b02", wordIndex: 2 },
      },
    });

    const partialBeatPatch = JSON.stringify({
      styleId: "pixel-diorama",
      beats: [
        {
          id: "b01",
          speaker: "actor:hevesy",
          rawScript: "Pada [[1940|seribu sembilan ratus empat puluh]] medali emas Nobel disembunyikan.",
        },
      ],
    });

    const report = salvageByoaiResponse(partialBeatPatch, multiBeatBase);
    expect(report.ok).toBe(true);
    expect(report.salvagedScene!.styleId).toBe("pixel-diorama");
    expect(report.salvagedScene!.beats.map((b) => b.id)).toEqual(["b01", "b02"]);
    expect(report.salvagedScene!.beats[0]!.rawScript).toContain("seribu sembilan ratus empat puluh");
    expect(report.salvagedScene!.music.climaxAt).toEqual({
      kind: "word",
      beatId: "b02",
      wordIndex: 2,
      offsetSec: 0,
    });
  });

  it("auto-heals hallucinated catalog assetIds across multi-scene scenes[] into real bundled .glb or 100K Sand3D queries (Layer 3.5)", () => {
    const base = makeBaseScene();
    const multiScenePaste = JSON.stringify({
      scenes: [
        {
          id: "s01",
          title: "Scene 1 · Bedroom",
          transition: "cut",
          environment: { builder: "interior_room", lightMood: "golden_hour", timeOfDay01: 0.25 },
          props: [
            {
              id: "bed-1",
              source: { type: "catalog", assetId: "wooden-bedroom-bed" },
              placement: { mode: "ground", x: -1.1, z: -1.6, yawDeg: 0 },
            },
          ],
        },
        {
          id: "s02",
          title: "Scene 2 · Concert Stage",
          transition: "crossfade",
          environment: { builder: "open_horizon", lightMood: "dusk", timeOfDay01: 0.72 },
          props: [
            {
              id: "harp-1",
              source: { type: "catalog", assetId: "golden-concert-harp" },
              placement: { mode: "ground", x: 0.8, z: -1.5, yawDeg: -14 },
            },
          ],
        },
      ],
      props: [],
      beats: [
        { id: "b01", sceneId: "s01", speaker: "actor:hevesy", rawScript: "Waking up early." },
        { id: "b02", sceneId: "s02", speaker: "narrator", rawScript: "Music fills the evening." },
      ],
    });

    const report = salvageByoaiResponse(multiScenePaste, base);
    expect(report.ok).toBe(true);
    expect(report.appliedLayers).toContain("L3.5:auto-heal-catalog-assets");
    expect(report.salvagedScene!.scenes).toHaveLength(2);
    expect(report.salvagedScene!.scenes[0]!.props[0]!.source).toEqual({
      type: "catalog",
      assetId: "cozy-bed",
    });
    expect(report.salvagedScene!.scenes[1]!.props[0]!.source.type).toBe("sand3d");
  });

  it("mechanically enforces assetPolicy === 'local_only' by salvaging explicit BYOAI sand3d props to offline catalog assets", () => {
    const localOnlyBase = SceneDocumentV1Schema.parse({
      ...makeBaseScene(),
      assetPolicy: "local_only",
    });
    const pasteWithOnlineSand3d = JSON.stringify({
      assetPolicy: "smart_hybrid",
      props: [
        {
          id: "sofa-1",
          source: { type: "sand3d", query: "living room sofa" },
          placement: { mode: "ground", x: -0.9, z: -1.4, yawDeg: 0 },
        },
        {
          id: "violin-1",
          source: { type: "sand3d", query: "orchestral violin", fallbackAssetId: "acoustic-guitar" },
          placement: { mode: "ground", x: 0.9, z: -1.4, yawDeg: 0 },
        },
      ],
    });

    const report = salvageByoaiResponse(pasteWithOnlineSand3d, localOnlyBase);
    expect(report.ok).toBe(true);
    expect(report.salvagedScene!.assetPolicy).toBe("local_only");
    expect(report.salvagedScene!.props.every((p) => p.source.type === "catalog")).toBe(true);
    expect(report.salvagedScene!.props[0]!.source).toEqual({
      type: "catalog",
      assetId: "living-sofa",
    });
    expect(report.salvagedScene!.props[1]!.source).toEqual({
      type: "catalog",
      assetId: "acoustic-guitar",
    });
  });

  it("attenuates laptop-fan noise floor and runs MicDspProcessor self-test cleanly", async () => {
    const sr = 24000;
    const quietNoise = new Float32Array(2400).fill(0.001); // ~ -60 dBFS floor
    const { avgAttenuationDb } = applySoftNoiseGate(quietNoise, sr, -40);
    expect(avgAttenuationDb).toBeLessThan(-10);

    const metrics = await runMicChainSelfTest();
    expect(Number.isFinite(metrics.outputRmsDb)).toBe(true);
    expect(metrics.sampleRate).toBe(24000);
  });
});

describe("BYOAI salvage: a flat timeline-shaped Stage 4 reply", () => {
  it("lands on the Owner's own film instead of failing on shape", async () => {
    const { readFileSync } = await import("node:fs");
    const base = SceneDocumentV1Schema.parse(
      JSON.parse(readFileSync(new URL("../../../templates/starter-workspace/episodes/alamehan-sand-locomotive/scene.json", import.meta.url), "utf8")),
    );
    const reply = readFileSync(new URL("./fixtures/flat-scene-reply.json", import.meta.url), "utf8");
    const report = salvageByoaiResponse(`Here you go:\n\`\`\`json\n${reply}\n\`\`\``, base);
    expect(report.warnings.filter((w) => /expected|Invalid input/.test(w))).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.appliedLayers).toContain("L2.5:convert-flat-shape");
    const scene = report.salvagedScene!;
    expect(scene.beats).toHaveLength(8);
    expect(report.droppedBeatIds).toEqual([]);
    expect(scene.props.length).toBe(23);
    expect(scene.props.find((p) => p.id === "prop-world-globe")?.placement).toMatchObject({ mode: "surface", targetId: "prop-manual-workbench", align: "left" });
    expect(scene.props.find((p) => p.id === "prop-gps-satellite")?.placement.mode).toBe("manual");
    expect(scene.props.find((p) => p.id === "prop-equation-board")?.decals?.[0]?.text).toContain("F = m·a");
    expect(scene.cameraTrack).toHaveLength(8);
    expect(scene.cameraTrack[0]?.framing).toMatchObject({ kind: "manual", fovDeg: 23 });
    expect(scene.hudTrack.map((h) => h.kind)).toEqual(["hero_stage_pill", "gauge_meter", "versus_bar", "floating_counter", "versus_bar", "hero_stage_pill"]);
    expect(scene.beats[0]?.actions[1]).toMatchObject({ actorId: "alamehan", clip: "wipe_dust", expression: "happy" });
  });
});
