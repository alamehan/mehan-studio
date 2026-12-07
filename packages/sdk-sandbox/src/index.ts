import type { MaterialRole } from "@mehan-studio/schema";
import type * as THREE from "three";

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
