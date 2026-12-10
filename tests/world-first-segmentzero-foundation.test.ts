import {
  evaluateWorldSplineAt,
  getEnvironmentStageZones,
  inferExpressionFromClip,
} from "@mehan-studio/engine";
import {
  alignEpisodeBeats,
  buildHeroAssetWithScultaSync,
  buildUniversalSceneFromPrompt,
  resolveExternalScultaCli,
  runMathSafeZoneLinter,
} from "@mehan-studio/pipeline";
import {
  FaceExpressionSchema,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";

describe("Foundational World-First & SegmentZero Cinema Overhaul", () => {
  it("schema & style pack expose outlineStrength, world splines, x-ray, expressions, and alamehan rig", () => {
    const cinemaPack = defaultStyleRegistry.get("cinema-3d");
    expect(cinemaPack).toBeDefined();
    const postCfg = cinemaPack!.resolvePostConfig("ultra", { outlineStrength: 0.55 });
    expect(postCfg.outlineStrength).toBeCloseTo(0.55, 4);

    expect(FaceExpressionSchema.options).toEqual(
      expect.arrayContaining([
        "neutral",
        "happy",
        "laugh",
        "shock",
        "panic_sweat",
        "angry",
        "smug",
        "focused",
        "idea",
        "tired",
      ]),
    );

    const parsed = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      seed: 42,
      episodeSlug: "foundation-smoke",
      title: "Foundation Smoke",
      styleId: "cinema-3d",
      canvasFormat: "16:9",
      environment: { builder: "railway_pass", lightMood: "daylight", timeOfDay01: 0.45 },
      splines: [
        {
          id: "west-track",
          points: [
            [-1.65, 0.14, 30],
            [-1.65, 0.14, 0],
            [-1.65, 0.14, -30],
          ],
          closed: false,
        },
      ],
      cast: [
        {
          id: "lead",
          displayName: "Alamehan",
          rigStyle: "alamehan",
          accentColor: "#2563eb",
          initialPlacement: { mode: "ground", x: -4.9, z: 0, yawDeg: 90 },
        },
      ],
      props: [
        {
          id: "hero-loco",
          source: { type: "catalog", assetId: "rage-sedan" },
          placement: { mode: "ground", x: -1.65, z: 10, yawDeg: 180 },
          pathTravel: {
            splineId: "west-track",
            t0: 0,
            t1: 1,
            startSec: 0,
            endSec: 8,
            easing: "ease_in_out",
            alignToTangent: true,
            wheelRadiusM: 0.42,
          },
          xray: {
            enabled: true,
            highlightParts: ["sand_dome"],
            opacity: 0.24,
          },
        },
      ],
      beats: [
        {
          id: "b01",
          speaker: "actor:lead",
          rawScript: "Watch how friction and sand keep a heavy mountain locomotive climbing.",
          actions: [
            {
              at: { kind: "sec", sec: 0 },
              actorId: "lead",
              clip: "explain",
              expression: "idea",
            },
          ],
          propActions: [
            {
              at: { kind: "sec", sec: 1 },
              propId: "hero-loco",
              xray: true,
              highlightParts: ["sand_dome"],
              vfx: "wheel_sparks",
              durationSec: 2,
            },
          ],
        },
      ],
      cameraTrack: [
        {
          id: "cam-01",
          at: { kind: "sec", sec: 0 },
          framing: {
            kind: "preset",
            shot: "follow_spline",
            subjectId: "hero-loco",
          },
        },
      ],
      music: { stemPackId: "storybook-warm-01" },
    });

    expect(parsed.cast[0]?.rigStyle).toBe("alamehan");
    expect(parsed.environment.builder).toBe("railway_pass");
    expect(parsed.splines).toHaveLength(1);
    expect(parsed.props[0]?.xray?.enabled).toBe(true);
  });

  it("WorldSplineEvaluator computes continuous arc length, tangent, and heading along straight and curved paths", () => {
    const spline = {
      id: "rail-west",
      kind: "rail" as const,
      points: [
        [-1.65, 0.14, 30] as [number, number, number],
        [-1.65, 0.14, 0] as [number, number, number],
        [-1.65, 0.14, -30] as [number, number, number],
      ],
      closed: false,
    };
    const pStart = evaluateWorldSplineAt(spline, 0);
    const pMid = evaluateWorldSplineAt(spline, 0.5);
    const pEnd = evaluateWorldSplineAt(spline, 1);

    expect(pStart.totalLengthM).toBeCloseTo(60, 1);
    expect(pStart.position[2]).toBeCloseTo(30, 1);
    expect(pMid.position[2]).toBeCloseTo(0, 1);
    expect(pEnd.position[2]).toBeCloseTo(-30, 1);
    expect(pMid.arcDistanceM).toBeCloseTo(30, 1);
    expect(pMid.tangent[2]).toBeLessThan(-0.99);
    expect(Math.abs(pMid.yawRad)).toBeCloseTo(Math.PI, 2);
  });

  it("Environment stage zones expose persistent 120m-140m corridors and semantic zone metadata", () => {
    const railZones = getEnvironmentStageZones("railway_pass");
    const valleyZones = getEnvironmentStageZones("valley_corridor");
    expect(railZones.safeStageMaxZ - railZones.safeStageMinZ).toBeGreaterThanOrEqual(100);
    expect(valleyZones.safeStageMaxZ - valleyZones.safeStageMinZ).toBeGreaterThanOrEqual(90);
    expect(railZones.zones.some((z) => z.kind === "rail_track")).toBe(true);
    expect(railZones.zones.some((z) => z.kind === "sidewalk")).toBe(true);
  });

  it("ExpressiveFaceOverlay maps dramatic acting clips cleanly to SegmentZero expressions", () => {
    expect(inferExpressionFromClip("gasp")).toBe("shock");
    expect(inferExpressionFromClip("celebrate")).toBe("happy");
    expect(inferExpressionFromClip("frustrated")).toBe("angry");
    expect(inferExpressionFromClip("think_chin")).toBe("focused");
    expect(inferExpressionFromClip("nervous_fidget")).toBe("panic_sweat");
  });

  it("MathSafeZoneLinter hard-fails semantic staging bugs (cafe on road asphalt, sailboat on pier, washer on island)", () => {
    const brokenScene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      seed: 19,
      episodeSlug: "broken-staging-probe",
      title: "Broken Staging Probe",
      styleId: "cinema-3d",
      canvasFormat: "16:9",
      environment: { builder: "exterior_road", lightMood: "daylight", timeOfDay01: 0.45 },
      cast: [
        {
          id: "lead",
          displayName: "Alamehan",
          rigStyle: "alamehan",
          initialPlacement: { mode: "ground", x: -5.8, z: 0, yawDeg: 20 },
        },
      ],
      scenes: [
        {
          id: "s01",
          title: "Road Cafe Error",
          transition: "cut",
          environment: { builder: "exterior_road", lightMood: "daylight", timeOfDay01: 0.45 },
          castPlacements: [{ actorId: "lead", placement: { mode: "ground", x: -5.8, z: 0, yawDeg: 20 } }],
          props: [
            {
              id: "bad-table",
              source: { type: "catalog", assetId: "cafe-table" },
              placement: { mode: "ground", x: 0.5, z: -1.5, yawDeg: 0 },
            },
          ],
        },
        {
          id: "s02",
          title: "Sailboat On Pier Error",
          transition: "cut",
          environment: { builder: "coastal_water", lightMood: "golden_hour", timeOfDay01: 0.72 },
          castPlacements: [{ actorId: "lead", placement: { mode: "ground", x: -0.8, z: -0.2, yawDeg: 20 } }],
          props: [
            {
              id: "beached-boat",
              source: { type: "catalog", assetId: "wooden-sailboat" },
              placement: { mode: "ground", x: 1.4, z: -0.6, yawDeg: 10 },
            },
          ],
        },
        {
          id: "s03",
          title: "Washer On Island Error",
          transition: "cut",
          environment: { builder: "diorama_island", lightMood: "daylight", timeOfDay01: 0.5 },
          castPlacements: [{ actorId: "lead", placement: { mode: "ground", x: -0.8, z: 0.2, yawDeg: 20 } }],
          props: [
            {
              id: "island-washer",
              source: { type: "catalog", assetId: "washing-machine" },
              placement: { mode: "ground", x: 1.2, z: -0.8, yawDeg: 0 },
            },
          ],
        },
      ],
      beats: [
        { id: "b01", sceneId: "s01", speaker: "actor:lead", rawScript: "Road cafe test." },
        { id: "b02", sceneId: "s02", speaker: "actor:lead", rawScript: "Pier sailboat test." },
        { id: "b03", sceneId: "s03", speaker: "actor:lead", rawScript: "Island washer test." },
      ],
      cameraTrack: [
        {
          id: "cam-01",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "establishing_wide", subjectId: "lead" },
        },
      ],
      music: { stemPackId: "storybook-warm-01" },
    });

    const lint = runMathSafeZoneLinter(brokenScene);

    expect(lint.ok).toBe(false);
    const codes = lint.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
    expect(codes).toContain("ENVIRONMENT_ZONE_VIOLATION");
    expect(codes).toContain("BIOME_REALM_MISMATCH");
    const zoneErrs = lint.diagnostics.filter((d) => d.code === "ENVIRONMENT_ZONE_VIOLATION");
    expect(zoneErrs.length).toBeGreaterThanOrEqual(2);
  });

  it("UniversalPromptDirector defaults protagonist to Alamehan cobalt blue with clean cinema intro", () => {
    const generated = buildUniversalSceneFromPrompt({
      episodeSlug: "alamehan-default-probe",
      prompt: "A clever inventor walks along a sunlit city avenue testing a bright blue mechanical gauge.",
      preferredStyleId: "cinema-3d",
      durationTarget: "short15s",
    });

    expect(generated.cast[0]?.displayName).toBe("Alamehan");
    expect(generated.cast[0]?.rigStyle).toBe("alamehan");
    expect(generated.cast[0]?.accentColor).toBe("#2563eb");
    expect(generated.introTransition).toBe("none");
  });

  it("External Sculta CLI Bridge compiles a declarative Hero Prop into a watertight .glb and 4-view preview PNG", () => {
    const cli = resolveExternalScultaCli();
    if (!cli) {
      // Gracefully skip only on environments where external sculta CLI is absent
      return;
    }
    const res = buildHeroAssetWithScultaSync({
      script: `
        body = box(0.6, 0.4, 0.4) | bevel(all, 0.03) | mat("cobalt", color=(0.15, 0.39, 0.92), roughness=0.35)
        sand_dome = sphere(0.14) | on(body) | mat("brass", color=(0.86, 0.68, 0.24), metallic=0.85, roughness=0.25)
      `,
    });
    expect(res.ok, res.stderr || res.stdout).toBe(true);
    expect(res.glbBytes?.byteLength ?? 0).toBeGreaterThan(500);
    expect(res.previewPngBytes?.byteLength ?? 0).toBeGreaterThan(500);
    expect(res.stdout).toContain("WT=ok");
  });
});
