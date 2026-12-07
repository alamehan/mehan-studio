import type { MaterialRole } from "@mehan-studio/schema";
import type {
  BeatModuleDefinition,
  DisposableResource,
  MaterialRoleOptions,
  PropModuleDefinition,
  SandboxContext,
} from "@mehan-studio/sdk-sandbox";
import type { StylePackDefinition } from "@mehan-studio/styles";
import type * as THREE from "three";
import { type DisposablePool, statelessRand01 } from "../math/DeterministicRng.js";

export interface MountedCustomProp {
  id: string;
  definition: PropModuleDefinition;
  ctx: SandboxContext;
  root: THREE.Group;
}

export interface MountedCustomBeat {
  beatId: string;
  startSec: number;
  endSec: number;
  definition: BeatModuleDefinition;
  ctx: SandboxContext;
  root: THREE.Group;
}

export function createSandboxContext(options: {
  episodeSeed: number;
  moduleId: string;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
}): SandboxContext {
  const { episodeSeed, moduleId, stylePack, styleParams, pool } = options;

  return {
    material(role: MaterialRole, matOpts?: MaterialRoleOptions) {
      const mat = stylePack.createMaterial(role, matOpts, styleParams);
      return pool.track(mat);
    },
    rand(index: number): number {
      return statelessRand01(episodeSeed, moduleId, index);
    },
    track<T extends DisposableResource>(resource: T): T {
      return pool.track(resource);
    },
  };
}
