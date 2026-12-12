import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyGroundTint } from "../src/lighting/LightPlanApplier.js";

describe("ground tint (snow, sand)", () => {
  it("a grass-painted ground turns to the tint, not to darker grass", () => {
    const root = new THREE.Group();
    const grass = new THREE.MeshStandardMaterial({ color: 0x5ca143, map: new THREE.Texture() });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), grass);
    const rock = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), new THREE.MeshStandardMaterial({ color: 0x777777 }));
    root.add(ground, rock);
    applyGroundTint(root, "#eef3f8");
    expect(grass.map).toBeNull();
    expect(grass.color.r).toBeGreaterThan(0.7);
    expect(grass.color.g).toBeGreaterThan(0.7);
    // Rocks keep their colour, so a snowfield still has dark accents.
    expect((rock.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x777777);
  });
});

describe("wet ground after rain", () => {
  it("the ground turns glossy and darker once; walls and rocks do not", async () => {
    const { applyWetGround } = await import("../src/lighting/LightPlanApplier.js");
    const root = new THREE.Group();
    const road = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.9 });
    root.add(new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), road));
    const wall = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.9 });
    root.add(new THREE.Mesh(new THREE.BoxGeometry(4, 3, 0.2), wall));
    expect(applyWetGround(root)).toBe(1);
    expect(road.roughness).toBeLessThanOrEqual(0.24);
    const dark = road.color.r;
    applyWetGround(root);
    expect(road.color.r).toBe(dark);
    expect(wall.roughness).toBe(0.9);
  });
});
