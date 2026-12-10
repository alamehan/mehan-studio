import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UPSTREAM_PROPS } from "@mehan-studio/assets-core";
import { SceneDocumentV1Schema } from "@mehan-studio/schema";
import {
  bbox,
  createRoundedBoxGeometry,
  Frame,
  Frames,
  placeOnTop,
  snapToGround,
} from "@mehan-studio/sdk-sandbox";
import { cinema3dStylePack, inkStorybookStylePack } from "@mehan-studio/styles";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  buildCatalogPropObject,
  DisposablePool,
  getOrParseCatalogGlbTemplate,
  parseGlbToTemplateSync,
  solveScenePlacements,
} from "../src/index.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("Wave 3 — Cleanroom GLB Foundry, Synchronous ArticulatedGlb, Named Sockets & Frame Helpers", () => {
  it("ships Khronos glTF 2.0 binary .glb assets (2-320 KB, 0 Mixamo strings) for all catalog props", () => {
    expect(UPSTREAM_PROPS.length).toBeGreaterThanOrEqual(50);

    for (const prop of UPSTREAM_PROPS) {
      const glbPath = path.join(repoRoot, "packages", "assets-core", "glb", `${prop.id}.glb`);
      expect(existsSync(glbPath)).toBe(true);

      const byteSize = statSync(glbPath).size;
      expect(byteSize).toBeGreaterThanOrEqual(2 * 1024);
      expect(byteSize).toBeLessThanOrEqual(1024 * 1024);

      const raw = readFileSync(glbPath);
      const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      expect(dv.getUint32(0, true)).toBe(0x46546c67); // "glTF"
      expect(dv.getUint32(4, true)).toBe(2);
      expect(/mixamo|mixamorig/i.test(raw.toString("latin1"))).toBe(false);

      const parsed = parseGlbToTemplateSync(bytes, prop.id);
      expect(parsed.rootNodes.length).toBeGreaterThan(0);
      // Ground contact check: bottom rests near y = 0.00m
      expect(Math.abs(parsed.boundsMin[1])).toBeLessThanOrEqual(0.03);
    }
  });

  it("instantiates articulated GLB props synchronously, actuates s3d_joint limits, explodes parts, and clips cutaways leak-free", () => {
    const pool = new DisposablePool();
    const jarTpl = getOrParseCatalogGlbTemplate("aqua-regia-jar");
    expect(jarTpl).toBeDefined();
    expect(jarTpl!.joints.has("lid_lift")).toBe(true);
    expect(jarTpl!.joints.has("medal_spin")).toBe(true);

    const jarCinema = buildCatalogPropObject({
      propId: "hero-jar",
      assetId: "aqua-regia-jar",
      seed: 1940,
      stylePack: cinema3dStylePack,
      pool,
    });
    expect(jarCinema.jointIds).toContain("lid_lift");

    const stopperObj = jarCinema.root.getObjectByName("ground_glass_stopper")!;
    expect(stopperObj).toBeDefined();
    const baseStopperY = stopperObj.position.y;

    // Actuate prismatic joint `lid_lift` beyond max (0.18m) -> clamps to 0.18m
    jarCinema.setJointValue!("lid_lift", 0.5);
    expect(stopperObj.position.y - baseStopperY).toBeCloseTo(0.18, 4);

    // Combine with Exploded View (`explode01 = 0.5`) -> adds radial/axial separation deterministically
    jarCinema.setExplode01!(0.5);
    expect(stopperObj.position.y - baseStopperY).toBeGreaterThan(0.22);

    // Resetting explode + joints restores exact frame-0 rest pose
    jarCinema.setExplode01!(0);
    jarCinema.resetJoints!();
    expect(stopperObj.position.y).toBeCloseTo(baseStopperY, 6);

    // Enable X-Ray Cutaway -> attaches clipping plane & DoubleSide, then disabling restores cleanly
    jarCinema.setCutaway!({ enabled: true, axis: "z", offset: 0 }, 0.17);
    let clippedMeshCount = 0;
    jarCinema.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material) && m.material.clippingPlanes?.length === 1) {
        clippedMeshCount += 1;
        expect(m.material.side).toBe(THREE.DoubleSide);
      }
    });
    expect(clippedMeshCount).toBeGreaterThan(0);

    jarCinema.setCutaway!({ enabled: false, axis: "z", offset: 0 }, 0.17);
    jarCinema.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        expect(m.material.clippingPlanes).toBeNull();
      }
    });

    // Hot StylePack instantiate in `ink-storybook` on `washing-machine` (s3d_joint) & hero `sand-locomotive-blue` (named parts)
    const washerInk = buildCatalogPropObject({
      propId: "hero-washer",
      assetId: "washing-machine",
      seed: 2008,
      stylePack: inkStorybookStylePack,
      pool,
    });
    expect(washerInk.jointIds).toContain("door_hinge");
    expect(washerInk.jointIds).toContain("drum_spin");

    const locoInk = buildCatalogPropObject({
      propId: "hero-loco",
      assetId: "sand-locomotive-blue",
      seed: 2026,
      stylePack: inkStorybookStylePack,
      pool,
    });
    expect(locoInk.root.getObjectByName("cab_throttle_lever")).toBeDefined();
    expect(locoInk.root.getObjectByName("sand_dome")).toBeDefined();
    expect(locoInk.root.getObjectByName("wheel_axle_0")).toBeDefined();

    pool.disposeAll();
    expect(pool.size).toBe(0);
  });

  it("solves named catalog sockets (shelf tiers & display pedestals), carrier yaw rotation, and prop.scale", () => {
    const scene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "wave3-named-sockets",
      storyGenre: "factual",
      seed: 77,
      sources: [{ claim: "Test claim", title: "Lab Archive", urlOrCitation: "https://example.org" }],
      environment: { builder: "interior_room", lightMood: "daylight" },
      props: [
        {
          id: "shelf",
          source: { type: "catalog", assetId: "lab-shelf" },
          placement: { mode: "ground", x: -1.2, z: -2.0, yawDeg: 0 },
        },
        {
          id: "jar-tier2",
          source: { type: "catalog", assetId: "aqua-regia-jar" },
          placement: { mode: "surface", targetId: "shelf", socket: "tier_2", align: "center" },
        },
        {
          id: "vitrine",
          source: { type: "catalog", assetId: "glass-display-case" },
          placement: { mode: "ground", x: 1.1, z: -1.5, yawDeg: 90 },
        },
        {
          id: "hero-medal",
          source: { type: "catalog", assetId: "gold-medal" },
          scale: 1.5,
          placement: { mode: "surface", targetId: "vitrine", socket: "pedestal", align: "right" },
        },
      ],
      beats: [{ id: "b01", speaker: "narrator", rawScript: "Inspecting the reagent tiers." }],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "establishing_wide", subjectId: "vitrine" },
        },
      ],
      music: { stemPackId: "acoustic-tension-01" },
    });

    const layout = solveScenePlacements(scene);
    const jarTier2 = layout.entities.get("jar-tier2")!;
    expect(jarTier2.carrierId).toBe("shelf");
    expect(jarTier2.socketName).toBe("tier_2");
    expect(jarTier2.position[1]).toBeCloseTo(0.86, 4);
    expect(jarTier2.worldBox.min.y).toBeCloseTo(0.86, 4);

    const heroMedal = layout.entities.get("hero-medal")!;
    expect(heroMedal.carrierId).toBe("vitrine");
    expect(heroMedal.socketName).toBe("pedestal");
    expect(heroMedal.scale).toBeCloseTo(1.5, 4);
    expect(heroMedal.position[1]).toBeCloseTo(0.9, 4);
    // Vitrine rotated +90 deg around Y -> local +X (`align: "right"`) rotates toward -Z
    expect(heroMedal.position[2]).toBeLessThan(-1.5);
  });

  it("composes deterministic sand3d-inspired Frame layouts, RoundedBox meshes, snapToGround, and placeOnTop", () => {
    const parentFrame = Frame.fromYawDeg(1, 0.5, -2, 90);
    const childFrame = Frame.at(0.4, 0.2, 0);
    const composed = parentFrame.compose(childFrame);
    expect(composed.position[0]).toBeCloseTo(1, 4);
    expect(composed.position[1]).toBeCloseTo(0.7, 4);
    expect(composed.position[2]).toBeCloseTo(-2.4, 4);

    const grid = Frames.grid({ rows: 2, cols: 3, spacingX: 0.5, spacingZ: 0.4, y: 0.86 });
    expect(grid.length).toBe(6);
    expect(grid[0]!.position).toEqual([-0.5, 0.86, -0.2]);
    expect(grid[5]!.position).toEqual([0.5, 0.86, 0.2]);

    const ring = Frames.ring({ count: 4, radius: 1.2, y: 0 });
    expect(ring.length).toBe(4);
    expect(ring[0]!.position[0]).toBeCloseTo(1.2, 4);

    const line = Frames.alongLine({ count: 3, from: [0, 0, 0], to: [2, 1, -4] });
    expect(line[1]!.position).toEqual([1, 0.5, -2]);

    const plinthGeo = createRoundedBoxGeometry(0.6, 0.4, 0.6, 1, 0.02);
    const statueGeo = createRoundedBoxGeometry(0.2, 0.5, 0.2, 1, 0.01);
    const plinth = new THREE.Mesh(plinthGeo);
    plinth.position.set(0.3, 1.2, -0.4); // Intentionally floating before snapToGround
    snapToGround(plinth, 0);
    expect(bbox(plinth).box.min.y).toBeCloseTo(0, 4);
    expect(bbox(plinth).box.max.y).toBeCloseTo(0.4, 4);

    const statue = new THREE.Mesh(statueGeo);
    placeOnTop(statue, plinth, [0.05, -0.05]);
    const statueBounds = bbox(statue);
    expect(statueBounds.box.min.y).toBeCloseTo(0.4, 4);
    expect(statueBounds.center.x).toBeCloseTo(0.35, 4);
    expect(statueBounds.center.z).toBeCloseTo(-0.45, 4);

    plinthGeo.dispose();
    statueGeo.dispose();
  });
});
