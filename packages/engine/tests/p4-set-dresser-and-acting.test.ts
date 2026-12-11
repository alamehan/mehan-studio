import { WorldInteriorFinishSpecSchema, WorldKitV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { roomInteriorBounds } from "../src/camera/FitCameraSolver.js";
import { evaluateMehanRigPoseStatic } from "../src/rig/MehanRig.js";
import { catalogGlbLibrary, ensureCatalogGlbLibrary, isCatalogGlbLibraryReady } from "../src/world/catalogGlbLibrary.js";
import { interiorDressingObstacleBoxes, planInteriorDressing } from "../src/world/InteriorDresser.js";
import { interiorFinishWallBoxes, planWorldKitFoliage, worldKitFoliageObstacleBoxes } from "../src/world/WorldKitCompiler.js";

const ROOMS = ["kitchen", "lab", "study", "classroom", "workshop", "cafe", "bedroom", "living", "office", "generic"] as const;

describe("P4 Set Dresser (interiors)", () => {
  for (const roomType of ROOMS) {
    it(`furnishes a ${roomType} inside its walls`, () => {
      const finish = WorldInteriorFinishSpecSchema.parse({ enabled: true, roomType, roomSize: [9, 4.2, 8], dressingSeed: 7 });
      const plan = planInteriorDressing(finish)!;
      expect(plan.pieces.length).toBeGreaterThan(8);
      const [rw, rh, rd] = finish.roomSize;
      for (const p of plan.pieces) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(rw / 2 + 1e-6);
        expect(Math.abs(p.z)).toBeLessThanOrEqual(rd / 2 + 1e-6);
        expect(p.y + p.h).toBeLessThanOrEqual(rh + 1e-6);
      }
      // Furniture keeps the camera out, and never reaches the middle of the room.
      for (const b of interiorDressingObstacleBoxes(finish)) {
        expect(b.min.x).toBeGreaterThanOrEqual(-rw / 2 - 0.2);
        expect(b.max.x).toBeLessThanOrEqual(rw / 2 + 0.2);
        expect(b.containsPoint({ x: 0, y: 0.5, z: 0 } as never)).toBe(false);
      }
      expect(plan.inset.back).toBeGreaterThan(0);
    });
  }

  it("varies the layout between films and repeats it within one", () => {
    const at = (seed: number) =>
      JSON.stringify(planInteriorDressing(WorldInteriorFinishSpecSchema.parse({ enabled: true, roomType: "study", dressingSeed: seed }))!.pieces);
    expect(at(1)).toBe(at(1));
    expect(at(1)).not.toBe(at(2));
  });

  it("leaves an unfurnished kit room as it was", () => {
    expect(planInteriorDressing(WorldInteriorFinishSpecSchema.parse({ enabled: true }))).toBeNull();
    expect(interiorDressingObstacleBoxes(WorldInteriorFinishSpecSchema.parse({ enabled: true }))).toEqual([]);
  });

  it("closes a furnished room with a fourth wall that bounds the camera", () => {
    const open = roomInteriorBounds(interiorFinishWallBoxes([9, 4.2, 8]))!;
    const closed = roomInteriorBounds(interiorFinishWallBoxes([9, 4.2, 8], true))!;
    expect(open.maxZ).toBeGreaterThan(4);
    expect(closed.maxZ).toBeLessThan(4);
    expect(closed.maxZ).toBeGreaterThan(3);
  });
});

describe("P4 outdoor scatter", () => {
  const kit = WorldKitV1Schema.parse({
    worldId: "meadow",
    foliage: { enabled: true, treeCount: 60, bushCount: 50, rockCount: 30, seed: 4, clearRadiusM: 10, palette: "meadow_olive" },
  });

  it("keeps the action's clearing and avoided ground free", () => {
    const avoid = [{ minX: 15, maxX: 40, minZ: -100, maxZ: 100 }];
    const plan = planWorldKitFoliage(kit, "ultra", avoid)!;
    expect(plan.trees.length).toBeGreaterThan(30);
    expect(plan.bushes.length).toBeGreaterThan(20);
    expect(plan.rocks.length).toBeGreaterThan(10);
    for (const p of [...plan.trees, ...plan.bushes, ...plan.rocks]) {
      expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(10);
      expect(p.x > 15 && p.x < 40).toBe(false);
    }
  });

  it("gives the camera obstacle boxes for every tree, bush and rock", () => {
    const plan = planWorldKitFoliage(kit)!;
    expect(worldKitFoliageObstacleBoxes(kit).length).toBe(plan.trees.length + plan.bushes.length + plan.rocks.length);
    expect(planWorldKitFoliage(WorldKitV1Schema.parse({ worldId: "bare" }))).toBeNull();
  });
});

describe("P4 acting: weight shifts", () => {
  const pose = (clip: string, t: number) => evaluateMehanRigPoseStatic({ actorId: "hero", timeSec: t, activeClip: clip, clipLocalSec: t });

  it("a standing actor moves their weight from leg to leg over a few seconds", () => {
    const xs = Array.from({ length: 40 }, (_, i) => pose("idle", i * 0.5).hipsPosX);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.025);
    // The free knee softens on one side at a time.
    const bent = Array.from({ length: 40 }, (_, i) => {
      const p = pose("explain", i * 0.5);
      return p.kneeLRotX > p.kneeRRotX ? "L" : "R";
    });
    expect(new Set(bent).size).toBe(2);
  });

  it("is deterministic and leaves seated actors alone", () => {
    expect(pose("idle", 3.3)).toEqual(pose("idle", 3.3));
    const a = evaluateMehanRigPoseStatic({ actorId: "hero", timeSec: 2, activeClip: "sit", clipLocalSec: 2, isSeated: true });
    const b = evaluateMehanRigPoseStatic({ actorId: "hero", timeSec: 9, activeClip: "sit", clipLocalSec: 9, isSeated: true });
    expect(Math.abs(a.hipsPosX - b.hipsPosX)).toBeLessThan(1e-9);
  });
});

describe("P4 catalog library loading", () => {
  it("loads once and serves synchronously", async () => {
    await ensureCatalogGlbLibrary();
    expect(isCatalogGlbLibraryReady()).toBe(true);
    expect(Object.keys(catalogGlbLibrary()).length).toBeGreaterThan(10);
    await ensureCatalogGlbLibrary();
  });
});
