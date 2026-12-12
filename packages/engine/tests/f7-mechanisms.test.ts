import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { mechAngleAt, PropMechanismDriver, parsePropMech, treadPoseAt } from "../src/world/PropMechanisms.js";

const keep = <T extends { dispose(): void }>(o: T): T => o;

describe("prop mechanisms (F7)", () => {
  it("reads a node's mechanism from its extras, with safe defaults", () => {
    expect(parsePropMech({ kind: "spin", axis: [1, 0, 0], drive: "travel", wheelRadiusM: 0.5 })).toEqual({
      kind: "spin",
      axis: [1, 0, 0],
      rateHz: 0.5,
      drive: "travel",
      wheelRadiusM: 0.5,
    });
    expect(parsePropMech({ kind: "wave" })).toEqual({ kind: "wave", amplitude: 0.12, rateHz: 1.1 });
    expect(parsePropMech({ kind: "teleport" })).toBeUndefined();
    expect(parsePropMech(null)).toBeUndefined();
  });

  it("turns a wheel by the distance travelled, without slipping", () => {
    const wheel = { rateHz: 0, drive: "travel" as const, wheelRadiusM: 0.5 };
    // One full turn rolls the wheel's circumference.
    expect(mechAngleAt(wheel, 0, 2 * Math.PI * 0.5)).toBeCloseTo(2 * Math.PI, 6);
    expect(mechAngleAt({ rateHz: 2, drive: "always" }, 0.25, 99)).toBeCloseTo(Math.PI, 6);
  });

  it("runs tread links around a closed track loop", () => {
    const L = 2;
    const r = 0.3;
    const loop = 2 * L + 2 * Math.PI * r;
    let prev = treadPoseAt(L, r, 0);
    expect(prev).toMatchObject({ y: r, z: -L / 2 });
    // The loop is continuous (no link jumps) and closes on itself.
    for (let s = 0.01; s <= loop; s += 0.01) {
      const p = treadPoseAt(L, r, s);
      expect(Math.hypot(p.y - prev.y, p.z - prev.z)).toBeLessThan(0.0125);
      prev = p;
    }
    const end = treadPoseAt(L, r, loop);
    expect(end.y).toBeCloseTo(r, 6);
    expect(end.z).toBeCloseTo(-L / 2, 6);
    // Every link stays on the track: on a run or on an end's circle.
    for (let s = 0; s < loop; s += 0.07) {
      const p = treadPoseAt(L, r, s);
      const onRun = Math.abs(Math.abs(p.y) - r) < 1e-6 && Math.abs(p.z) <= L / 2 + 1e-6;
      const cz = p.z > 0 ? L / 2 : -L / 2;
      const onEnd = Math.abs(Math.hypot(p.y, p.z - cz) - r) < 1e-6;
      expect(onRun || onEnd).toBe(true);
    }
  });

  it("moves a coupling rod around its crank circle with the wheels", () => {
    const rod = new THREE.Group();
    rod.position.set(0, 0.5, 0);
    const d = new PropMechanismDriver();
    d.add(rod, { kind: "crank", plane: "yz", radius: 0.2, rateHz: 0, phaseDeg: 0, drive: "travel", wheelRadiusM: 0.5 }, keep);
    for (const travel of [0, 0.3, 0.9, 2.2]) {
      d.evaluate(0, 1, travel);
      const a = travel / 0.5;
      expect(rod.position.y).toBeCloseTo(0.5 - 0.2 * Math.sin(a), 6);
      expect(rod.position.z).toBeCloseTo(0.2 * Math.cos(a), 6);
    }
  });

  it("waves every stripe of a flag as one cloth, still at the pole", () => {
    const cloth = new THREE.Group();
    const stripe = (y: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.2, 12, 1), new THREE.MeshBasicMaterial());
      m.position.set(0.6, y, 0);
      cloth.add(m);
      return m;
    };
    const top = stripe(0.1);
    const bottom = stripe(-0.1);
    const d = new PropMechanismDriver();
    d.add(cloth, { kind: "wave", amplitude: 0.12, rateHz: 1.1 }, keep);
    const zAt = (m: THREE.Mesh, x: number): number[] => {
      const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute;
      const out: number[] = [];
      for (let i = 0; i < pos.count; i += 1) if (Math.abs(pos.getX(i) + m.position.x - x) < 1e-4) out.push(pos.getZ(i));
      return out;
    };
    let moved = 0;
    for (const t of [0.1, 0.37, 0.8]) {
      d.evaluate(t, 7);
      // The pole edge stays put; the free end moves; both stripes move alike at the same x.
      for (const z of [...zAt(top, 0), ...zAt(bottom, 0)]) expect(Math.abs(z)).toBeLessThan(1e-6);
      const a = zAt(top, 1.2);
      const b = zAt(bottom, 1.2);
      expect(a.length).toBeGreaterThan(0);
      for (const z of b) expect(z).toBeCloseTo(a[0]!, 6);
      moved = Math.max(moved, Math.abs(a[0]!));
    }
    expect(moved).toBeGreaterThan(0.02);
  });

  it("bobs a buoy and swings a pendulum around their rest pose", () => {
    const buoy = new THREE.Group();
    buoy.position.set(1, 0, 2);
    const bell = new THREE.Group();
    const d = new PropMechanismDriver();
    d.add(buoy, { kind: "bob", amplitude: 0.05, rateHz: 0.4 }, keep);
    d.add(bell, { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 12, rateHz: 0.6 }, keep);
    for (let t = 0; t < 3; t += 0.2) {
      d.evaluate(t, 3);
      expect(Math.abs(buoy.position.y)).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(buoy.position.x).toBe(1);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(bell.quaternion.w)));
      expect(angle).toBeLessThanOrEqual((12 * Math.PI) / 180 + 1e-6);
    }
  });
});
