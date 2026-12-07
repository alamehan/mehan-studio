import type { MaterialRole } from "@mehan-studio/schema";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface MaterialRoleOptions {
  tintHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  flatShading?: boolean;
}

export interface DisposableResource {
  dispose(): void;
}

export interface SandboxContext {
  /**
   * Obtains a Three.js Material adapted automatically to the active StylePack
   * (`cinema-3d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`, or custom packs).
   */
  material(role: MaterialRole, options?: MaterialRoleOptions): THREE.Material;
  /**
   * Deterministic stateless pseudo-random scalar in `[0, 1)` keyed by `(episodeSeed, moduleId, index)`.
   * Safe across arbitrary out-of-order `renderAt(t)` timeline seeks.
   */
  rand(index: number): number;
  /**
   * Registers custom BufferGeometry / Texture / Material instances for automatic GPU disposal.
   */
  track<T extends DisposableResource>(resource: T): T;
}

export interface SemanticSocketOffset {
  position: [number, number, number];
  rotationDeg?: [number, number, number];
}

export interface PropModuleDefinition {
  id: string;
  sockets?: Record<string, SemanticSocketOffset>;
  build(ctx: SandboxContext): THREE.Group;
  update?(timeSec: number, ctx: SandboxContext, root: THREE.Group): void;
}

export interface BeatModuleDefinition {
  id: string;
  build(ctx: SandboxContext): THREE.Group;
  update(globalTimeSec: number, beatLocalSec: number, ctx: SandboxContext, root: THREE.Group): void;
}

export function defineProp(definition: PropModuleDefinition): PropModuleDefinition {
  return definition;
}

export function defineBeat(definition: BeatModuleDefinition): BeatModuleDefinition {
  return definition;
}

/**
 * Creates a beveled/filleted `RoundedBoxGeometry` usable inside AST-gated sandbox modules
 * without needing direct `three/examples/jsm/*` sub-path imports.
 */
export function createRoundedBoxGeometry(
  width = 1,
  height = 1,
  depth = 1,
  segments = 2,
  radius = 0.02,
): THREE.BufferGeometry {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

const DEG_TO_RAD = Math.PI / 180;

/**
 * Immutable 3D coordinate frame (`position`, `quaternion`, `scale`) for deterministic,
 * composable procedural kitbashing (cleanroom inspired by `sand3d` spatial frame algebra).
 */
export class Frame {
  readonly position: readonly [number, number, number];
  readonly quaternion: readonly [number, number, number, number];
  readonly scale: readonly [number, number, number];

  constructor(
    position: readonly [number, number, number] = [0, 0, 0],
    quaternion: readonly [number, number, number, number] = [0, 0, 0, 1],
    scale: readonly [number, number, number] = [1, 1, 1],
  ) {
    this.position = [position[0], position[1], position[2]];
    this.quaternion = [quaternion[0], quaternion[1], quaternion[2], quaternion[3]];
    this.scale = [scale[0], scale[1], scale[2]];
  }

  static identity(): Frame {
    return new Frame([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);
  }

  static at(x: number, y: number, z: number): Frame {
    return new Frame([x, y, z], [0, 0, 0, 1], [1, 1, 1]);
  }

  static fromYawDeg(x: number, y: number, z: number, yawDeg: number): Frame {
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yawDeg * DEG_TO_RAD,
    );
    return new Frame([x, y, z], [q.x, q.y, q.z, q.w], [1, 1, 1]);
  }

  toMatrix4(): THREE.Matrix4 {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(this.position[0], this.position[1], this.position[2]),
      new THREE.Quaternion(
        this.quaternion[0],
        this.quaternion[1],
        this.quaternion[2],
        this.quaternion[3],
      ),
      new THREE.Vector3(this.scale[0], this.scale[1], this.scale[2]),
    );
  }

  static fromMatrix4(m: THREE.Matrix4): Frame {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    m.decompose(p, q, s);
    return new Frame([p.x, p.y, p.z], [q.x, q.y, q.z, q.w], [s.x, s.y, s.z]);
  }

  /**
   * Translates along this frame's local axes `(dx, dy, dz)`.
   */
  translate(dx: number, dy: number, dz: number): Frame {
    const q = new THREE.Quaternion(
      this.quaternion[0],
      this.quaternion[1],
      this.quaternion[2],
      this.quaternion[3],
    );
    const delta = new THREE.Vector3(
      dx * this.scale[0],
      dy * this.scale[1],
      dz * this.scale[2],
    ).applyQuaternion(q);
    return new Frame(
      [this.position[0] + delta.x, this.position[1] + delta.y, this.position[2] + delta.z],
      this.quaternion,
      this.scale,
    );
  }

  rotateAxisDeg(axis: readonly [number, number, number], angleDeg: number): Frame {
    const qBase = new THREE.Quaternion(
      this.quaternion[0],
      this.quaternion[1],
      this.quaternion[2],
      this.quaternion[3],
    );
    const qRot = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(axis[0], axis[1], axis[2]).normalize(),
      angleDeg * DEG_TO_RAD,
    );
    qBase.multiply(qRot);
    return new Frame(this.position, [qBase.x, qBase.y, qBase.z, qBase.w], this.scale);
  }

  rotateXDeg(deg: number): Frame {
    return this.rotateAxisDeg([1, 0, 0], deg);
  }

  rotateYDeg(deg: number): Frame {
    return this.rotateAxisDeg([0, 1, 0], deg);
  }

  rotateZDeg(deg: number): Frame {
    return this.rotateAxisDeg([0, 0, 1], deg);
  }

  scaleBy(factor: number | readonly [number, number, number]): Frame {
    if (typeof factor === "number") {
      return new Frame(this.position, this.quaternion, [
        this.scale[0] * factor,
        this.scale[1] * factor,
        this.scale[2] * factor,
      ]);
    }
    return new Frame(this.position, this.quaternion, [
      this.scale[0] * factor[0],
      this.scale[1] * factor[1],
      this.scale[2] * factor[2],
    ]);
  }

  /**
   * Hierarchical frame composition (`this * child`).
   */
  compose(child: Frame): Frame {
    const m = this.toMatrix4().multiply(child.toMatrix4());
    return Frame.fromMatrix4(m);
  }

  /**
   * Applies this coordinate frame's TRS directly onto a Three.js `Object3D`.
   */
  applyTo<T extends THREE.Object3D>(object: T): T {
    object.position.set(this.position[0], this.position[1], this.position[2]);
    object.quaternion.set(
      this.quaternion[0],
      this.quaternion[1],
      this.quaternion[2],
      this.quaternion[3],
    );
    object.scale.set(this.scale[0], this.scale[1], this.scale[2]);
    return object;
  }

  /**
   * Applies this frame onto `child` and attaches it to `parent`.
   */
  mount<T extends THREE.Object3D>(parent: THREE.Object3D, child: T): T {
    this.applyTo(child);
    parent.add(child);
    return child;
  }
}

export interface GridFramesOptions {
  rows: number;
  cols: number;
  spacingX: number;
  spacingZ: number;
  y?: number;
  centered?: boolean;
}

export interface RingFramesOptions {
  count: number;
  radius: number;
  y?: number;
  startAngleDeg?: number;
  faceCenter?: boolean;
}

export interface LineFramesOptions {
  count: number;
  from: readonly [number, number, number];
  to: readonly [number, number, number];
}

export const Frames = {
  grid(options: GridFramesOptions): Frame[] {
    const rows = Math.max(0, Math.floor(options.rows));
    const cols = Math.max(0, Math.floor(options.cols));
    const y = options.y ?? 0;
    const centered = options.centered ?? true;
    const x0 = centered ? -((cols - 1) * options.spacingX) * 0.5 : 0;
    const z0 = centered ? -((rows - 1) * options.spacingZ) * 0.5 : 0;

    const out: Frame[] = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        out.push(Frame.at(x0 + c * options.spacingX, y, z0 + r * options.spacingZ));
      }
    }
    return out;
  },

  ring(options: RingFramesOptions): Frame[] {
    const count = Math.max(0, Math.floor(options.count));
    if (count === 0) return [];
    const y = options.y ?? 0;
    const startRad = (options.startAngleDeg ?? 0) * DEG_TO_RAD;
    const faceCenter = options.faceCenter ?? true;

    const out: Frame[] = [];
    for (let i = 0; i < count; i += 1) {
      const theta = startRad + (i / count) * Math.PI * 2;
      const x = Math.cos(theta) * options.radius;
      const z = Math.sin(theta) * options.radius;
      const yawDeg = faceCenter ? (-theta * 180) / Math.PI - 90 : 0;
      out.push(Frame.fromYawDeg(x, y, z, yawDeg));
    }
    return out;
  },

  alongLine(options: LineFramesOptions): Frame[] {
    const count = Math.max(0, Math.floor(options.count));
    if (count === 0) return [];
    if (count === 1) {
      return [Frame.at(options.from[0], options.from[1], options.from[2])];
    }
    const out: Frame[] = [];
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      out.push(
        Frame.at(
          options.from[0] + (options.to[0] - options.from[0]) * t,
          options.from[1] + (options.to[1] - options.from[1]) * t,
          options.from[2] + (options.to[2] - options.from[2]) * t,
        ),
      );
    }
    return out;
  },
};

export interface ObjectBoundsInfo {
  box: THREE.Box3;
  size: THREE.Vector3;
  center: THREE.Vector3;
}

/**
 * Computes world/parent-space bounding box, dimensions, and centroid of an `Object3D`.
 */
export function bbox(object: THREE.Object3D): ObjectBoundsInfo {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }
  return { box, size, center };
}

/**
 * Shifts `object.position.y` so its lowest vertex rests flush on `groundY` (`0.000m` default).
 */
export function snapToGround<T extends THREE.Object3D>(object: T, groundY = 0): T {
  const info = bbox(object);
  if (!info.box.isEmpty()) {
    object.position.y += groundY - info.box.min.y;
    object.updateMatrixWorld(true);
  }
  return object;
}

/**
 * Places `child` flush on top of `carrier`'s bounding box (`carrier.max.y`), centered over
 * `carrier` plus optional `offsetXZ`.
 */
export function placeOnTop<T extends THREE.Object3D>(
  child: T,
  carrier: THREE.Object3D,
  offsetXZ: readonly [number, number] = [0, 0],
): T {
  const carrierBounds = bbox(carrier);
  const childBounds = bbox(child);
  if (carrierBounds.box.isEmpty() || childBounds.box.isEmpty()) {
    return child;
  }
  const dx = carrierBounds.center.x + offsetXZ[0] - childBounds.center.x;
  const dy = carrierBounds.box.max.y - childBounds.box.min.y;
  const dz = carrierBounds.center.z + offsetXZ[1] - childBounds.center.z;
  child.position.x += dx;
  child.position.y += dy;
  child.position.z += dz;
  child.updateMatrixWorld(true);
  return child;
}
