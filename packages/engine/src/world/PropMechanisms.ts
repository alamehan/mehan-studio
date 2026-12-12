import * as THREE from "three";

/**
 * Parts that move on their own while a film plays, read from a node's `s3d_mech` extras (the
 * Foundry writes them): fans and wheels spin, coupling rods circle with their wheels, tank treads
 * run around their track, flags wave, buoys bob, pendulums swing. Every pose is closed-form in
 * time (and in distance travelled, for wheels and tracks), so scrubbing and seeking are exact.
 */
export type PropMech =
  | { kind: "spin"; axis: [number, number, number]; rateHz: number; drive: "always" | "travel"; wheelRadiusM?: number }
  | {
      kind: "crank";
      plane: "yz" | "xy";
      radius: number;
      rateHz: number;
      phaseDeg: number;
      drive: "always" | "travel";
      wheelRadiusM?: number;
    }
  | {
      kind: "tread";
      index: number;
      count: number;
      length: number;
      radius: number;
      speedMps: number;
      drive: "always" | "travel";
    }
  | { kind: "wave"; amplitude: number; rateHz: number }
  | { kind: "bob"; amplitude: number; rateHz: number }
  | { kind: "swing"; axis: [number, number, number]; amplitudeDeg: number; rateHz: number };

const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const vec = (v: unknown, d: [number, number, number]): [number, number, number] =>
  Array.isArray(v) && v.length >= 3 ? [num(v[0], d[0]), num(v[1], d[1]), num(v[2], d[2])] : d;
const drive = (v: unknown): "always" | "travel" => (v === "travel" ? "travel" : "always");

/** A node's mechanism from its extras (undefined when it has none or it is malformed). */
export function parsePropMech(raw: unknown): PropMech | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const wheel = typeof r.wheelRadiusM === "number" && r.wheelRadiusM > 0 ? { wheelRadiusM: r.wheelRadiusM } : {};
  switch (r.kind) {
    case "spin":
      return { kind: "spin", axis: vec(r.axis, [0, 1, 0]), rateHz: num(r.rateHz, 0.5), drive: drive(r.drive), ...wheel };
    case "crank":
      return {
        kind: "crank",
        plane: r.plane === "xy" ? "xy" : "yz",
        radius: num(r.radius, 0.1),
        rateHz: num(r.rateHz, 0.5),
        phaseDeg: num(r.phaseDeg, 0),
        drive: drive(r.drive),
        ...wheel,
      };
    case "tread":
      return {
        kind: "tread",
        index: Math.max(0, Math.floor(num(r.index, 0))),
        count: Math.max(1, Math.floor(num(r.count, 1))),
        length: Math.max(1e-3, num(r.length, 1)),
        radius: Math.max(1e-3, num(r.radius, 0.2)),
        speedMps: num(r.speedMps, 0.6),
        drive: drive(r.drive),
      };
    case "wave":
      return { kind: "wave", amplitude: num(r.amplitude, 0.12), rateHz: num(r.rateHz, 1.1) };
    case "bob":
      return { kind: "bob", amplitude: num(r.amplitude, 0.05), rateHz: num(r.rateHz, 0.4) };
    case "swing":
      return { kind: "swing", axis: vec(r.axis, [0, 0, 1]), amplitudeDeg: num(r.amplitudeDeg, 12), rateHz: num(r.rateHz, 0.6) };
    default:
      return undefined;
  }
}

/** The angle (radians) a spinning or cranking part has turned by. */
export function mechAngleAt(m: { rateHz: number; drive: "always" | "travel"; wheelRadiusM?: number }, t: number, travelM: number): number {
  if (m.drive === "travel") return travelM / (m.wheelRadiusM ?? 0.4);
  return 2 * Math.PI * m.rateHz * t;
}

/**
 * Where a tread link sits on a track loop in the yz plane (straight length `length`, ends of
 * radius `radius`, centred on the origin), `s` metres along it from the top front, and the
 * angle it leans by (radians about x).
 */
export function treadPoseAt(length: number, radius: number, s: number): { y: number; z: number; angle: number } {
  const half = length / 2;
  const arc = Math.PI * radius;
  const loop = 2 * length + 2 * arc;
  let u = ((s % loop) + loop) % loop;
  // Top run, moving towards +z.
  if (u < length) return { y: radius, z: -half + u, angle: 0 };
  u -= length;
  // Front end, turning down.
  if (u < arc) {
    const a = u / radius;
    return { y: radius * Math.cos(a), z: half + radius * Math.sin(a), angle: a };
  }
  u -= arc;
  // Bottom run, moving towards -z.
  if (u < length) return { y: -radius, z: half - u, angle: Math.PI };
  u -= length;
  const a = u / radius;
  return { y: -radius * Math.cos(a), z: -half - radius * Math.sin(a), angle: Math.PI + a };
}

interface WaveMesh {
  geometry: THREE.BufferGeometry;
  rest: Float32Array;
  /** Each vertex's share of the way from the pole to the free end, over the whole part. */
  along: Float32Array;
  /** Group-space displacement to mesh-local (inverse of the mesh's linear transform in the group). */
  toLocal: THREE.Matrix3;
}

interface MechBinding {
  group: THREE.Group;
  mech: PropMech;
  basePosition: THREE.Vector3;
  baseQuaternion: THREE.Quaternion;
  waves: WaveMesh[];
  phase: number;
}

const qTmp = new THREE.Quaternion();
const axisTmp = new THREE.Vector3();
const dTmp = new THREE.Vector3();
/** Cloth length (pole to free end) of each waving part. */
const waveWidth = new WeakMap<THREE.Object3D, number>();

/** Drives a prop's self-moving parts. */
export class PropMechanismDriver {
  private readonly bindings: MechBinding[] = [];

  get size(): number {
    return this.bindings.length;
  }

  /**
   * Adds a part. A waving part gets its own copy of its meshes' geometry (the cloth bends per
   * prop), tracked by `track` for disposal.
   */
  add(group: THREE.Group, mech: PropMech, track: <T extends { dispose(): void }>(o: T) => T): void {
    const waves: WaveMesh[] = [];
    // Marks the part (inspection and tests find a prop's moving parts by it).
    group.userData.mech = mech.kind;
    if (mech.kind === "wave") {
      // Every mesh under the part waves as one cloth (a striped flag is several meshes): vertex
      // positions are measured in the part's own space, so the stripes share one pole and one end.
      const meshes: { mesh: THREE.Mesh; rel: THREE.Matrix4 }[] = [];
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const rel = new THREE.Matrix4();
        for (let n: THREE.Object3D | null = mesh; n && n !== group; n = n.parent) {
          n.updateMatrix();
          rel.premultiply(n.matrix);
        }
        meshes.push({ mesh, rel });
      });
      const v = new THREE.Vector3();
      let minX = Infinity;
      let maxX = -Infinity;
      for (const { mesh, rel } of meshes) {
        const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(rel);
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
        }
      }
      const width = Math.max(1e-3, maxX - minX);
      for (const { mesh, rel } of meshes) {
        const geometry = track(mesh.geometry.clone());
        mesh.geometry = geometry;
        const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
        const rest = new Float32Array(pos.array as ArrayLike<number>);
        const along = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(rel);
          along[i] = (v.x - minX) / width;
        }
        const toLocal = new THREE.Matrix3().setFromMatrix4(rel).invert();
        waves.push({ geometry, rest, along, toLocal });
      }
      waveWidth.set(group, width);
    }
    this.bindings.push({
      group,
      mech,
      basePosition: group.position.clone(),
      baseQuaternion: group.quaternion.clone(),
      waves,
      phase: this.bindings.length * 0.37,
    });
  }

  has(group: THREE.Object3D): boolean {
    return this.bindings.some((b) => b.group === group);
  }

  /** Poses every part at `t` seconds, `travelM` metres travelled by the prop. */
  evaluate(t: number, seed: number, travelM = 0): void {
    const seedPhase = (seed % 997) * 0.013;
    for (const b of this.bindings) {
      const m = b.mech;
      const g = b.group;
      switch (m.kind) {
        case "spin": {
          const angle = mechAngleAt(m, t, travelM);
          axisTmp.set(...m.axis).normalize();
          g.quaternion.copy(b.baseQuaternion).multiply(qTmp.setFromAxisAngle(axisTmp, angle));
          break;
        }
        case "crank": {
          const a = mechAngleAt(m, t, travelM) + (m.phaseDeg * Math.PI) / 180;
          if (m.plane === "yz") g.position.set(b.basePosition.x, b.basePosition.y - m.radius * Math.sin(a), b.basePosition.z + m.radius * Math.cos(a));
          else g.position.set(b.basePosition.x + m.radius * Math.cos(a), b.basePosition.y + m.radius * Math.sin(a), b.basePosition.z);
          break;
        }
        case "tread": {
          const loop = 2 * m.length + 2 * Math.PI * m.radius;
          const s = (m.index / m.count) * loop + (m.drive === "travel" ? travelM : m.speedMps * t);
          const p = treadPoseAt(m.length, m.radius, s);
          g.position.set(b.basePosition.x, b.basePosition.y + p.y, b.basePosition.z + p.z);
          g.quaternion.copy(b.baseQuaternion).multiply(qTmp.setFromAxisAngle(axisTmp.set(1, 0, 0), p.angle));
          break;
        }
        case "wave": {
          const w = 2 * Math.PI * m.rateHz * t + seedPhase;
          const width = waveWidth.get(g) ?? 1;
          for (const wm of b.waves) {
            const pos = wm.geometry.getAttribute("position") as THREE.BufferAttribute;
            const arr = pos.array as Float32Array;
            for (let i = 0, k = 0; i < arr.length; i += 3, k += 1) {
              const f = wm.along[k]!;
              // The cloth is still at the pole and ripples more towards the free end.
              dTmp
                .set(0, m.amplitude * 0.25 * width * f * Math.cos(w * 0.9 - f * 4.1), m.amplitude * width * f * Math.sin(w - f * 5.2))
                .applyMatrix3(wm.toLocal);
              arr[i] = wm.rest[i]! + dTmp.x;
              arr[i + 1] = wm.rest[i + 1]! + dTmp.y;
              arr[i + 2] = wm.rest[i + 2]! + dTmp.z;
            }
            pos.needsUpdate = true;
            wm.geometry.computeVertexNormals();
          }
          break;
        }
        case "bob":
          g.position.set(b.basePosition.x, b.basePosition.y + m.amplitude * Math.sin(2 * Math.PI * m.rateHz * t + seedPhase + b.phase), b.basePosition.z);
          break;
        case "swing": {
          const a = ((m.amplitudeDeg * Math.PI) / 180) * Math.sin(2 * Math.PI * m.rateHz * t + seedPhase + b.phase);
          axisTmp.set(...m.axis).normalize();
          g.quaternion.copy(b.baseQuaternion).multiply(qTmp.setFromAxisAngle(axisTmp, a));
          break;
        }
      }
    }
  }
}
