import { findCatalogProp } from "@mehan-studio/assets-core";
import type { SceneDocumentV1, SemanticPlacement } from "@mehan-studio/schema";
import * as THREE from "three";

export interface SolvedEntityPlacement {
  id: string;
  kind: "actor" | "prop";
  mode: SemanticPlacement["mode"];
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
  dimensions: [number, number, number];
  worldBox: THREE.Box3;
  expectedSupportY: number | null; // null when held in hand or manually overridden
}

export interface SolvedSceneLayout {
  entities: Map<string, SolvedEntityPlacement>;
}

const ACTOR_DEFAULT_DIMS: [number, number, number] = [0.48, 1.74, 0.34];

function makeAabbFromBottomOrigin(
  pos: [number, number, number],
  dims: [number, number, number],
  scale = 1,
): THREE.Box3 {
  const halfW = (dims[0] * scale) / 2;
  const h = dims[1] * scale;
  const halfD = (dims[2] * scale) / 2;
  return new THREE.Box3(
    new THREE.Vector3(pos[0] - halfW, pos[1], pos[2] - halfD),
    new THREE.Vector3(pos[0] + halfW, pos[1] + h, pos[2] + halfD),
  );
}

/**
 * Deterministically solves semantic placements (`ground`, `surface`, `hold`, `manual`)
 * for all cast members and props. Runs identically in headless Node (`MathSafeZoneLinter`)
 * and WebGL (`StageRuntime`).
 */
export function solveScenePlacements(
  scene: SceneDocumentV1,
  customPropDimensions: ReadonlyMap<string, [number, number, number]> = new Map(),
): SolvedSceneLayout {
  const entities = new Map<string, SolvedEntityPlacement>();

  const resolvePlacement = (
    id: string,
    kind: "actor" | "prop",
    placement: SemanticPlacement,
    dims: [number, number, number],
  ): SolvedEntityPlacement => {
    if (placement.mode === "ground") {
      const pos: [number, number, number] = [placement.x, 0, placement.z];
      return {
        id,
        kind,
        mode: "ground",
        position: pos,
        rotationDeg: [0, placement.yawDeg, 0],
        scale: 1,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, 1),
        expectedSupportY: 0,
      };
    }

    if (placement.mode === "manual") {
      const pos = placement.position;
      return {
        id,
        kind,
        mode: "manual",
        position: pos,
        rotationDeg: placement.rotationDeg,
        scale: placement.scale,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, placement.scale),
        expectedSupportY: null,
      };
    }

    if (placement.mode === "surface") {
      const target = entities.get(placement.targetId);
      if (!target) {
        const fallbackPos: [number, number, number] = [placement.offsetXZ[0], 0, placement.offsetXZ[1]];
        return {
          id,
          kind,
          mode: "surface",
          position: fallbackPos,
          rotationDeg: [0, 0, 0],
          scale: 1,
          dimensions: dims,
          worldBox: makeAabbFromBottomOrigin(fallbackPos, dims, 1),
          expectedSupportY: 0,
        };
      }

      const supportY = target.worldBox.max.y;
      const targetW = target.dimensions[0] * target.scale;
      const targetD = target.dimensions[2] * target.scale;
      let alignX = 0;
      let alignZ = 0;
      if (placement.align === "left") alignX = -targetW * 0.28;
      if (placement.align === "right") alignX = targetW * 0.28;
      if (placement.align === "front") alignZ = targetD * 0.24;
      if (placement.align === "back") alignZ = -targetD * 0.24;

      const pos: [number, number, number] = [
        target.position[0] + alignX + placement.offsetXZ[0],
        supportY,
        target.position[2] + alignZ + placement.offsetXZ[1],
      ];
      return {
        id,
        kind,
        mode: "surface",
        position: pos,
        rotationDeg: [...target.rotationDeg],
        scale: 1,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, 1),
        expectedSupportY: supportY,
      };
    }

    // mode === "hold"
    const holder = entities.get(placement.actorId);
    const side = placement.hand === "left" ? -1 : 1;
    const basePos = holder ? holder.position : ([0, 0, 0] as [number, number, number]);
    const yawRad = holder ? (holder.rotationDeg[1] * Math.PI) / 180 : 0;
    const localHandX = side * 0.24;
    const localHandZ = 0.22;
    const worldX = basePos[0] + localHandX * Math.cos(yawRad) + localHandZ * Math.sin(yawRad);
    const worldZ = basePos[2] - localHandX * Math.sin(yawRad) + localHandZ * Math.cos(yawRad);
    const pos: [number, number, number] = [worldX, basePos[1] + 1.02, worldZ];

    return {
      id,
      kind,
      mode: "hold",
      position: pos,
      rotationDeg: holder ? [...holder.rotationDeg] : [0, 0, 0],
      scale: 1,
      dimensions: dims,
      worldBox: makeAabbFromBottomOrigin(pos, dims, 1),
      expectedSupportY: null,
    };
  };

  // 1. Solve cast placements first
  for (const actor of scene.cast) {
    entities.set(
      actor.id,
      resolvePlacement(actor.id, "actor", actor.initialPlacement, ACTOR_DEFAULT_DIMS),
    );
  }

  // 2. Solve non-surface props first so tables/shelves exist before surface-mounted props
  const deferredSurfaceProps: typeof scene.props = [];
  for (const prop of scene.props) {
    if (prop.placement.mode === "surface" && !entities.has(prop.placement.targetId)) {
      deferredSurfaceProps.push(prop);
      continue;
    }
    const cat = prop.source.type === "catalog" ? findCatalogProp(prop.source.assetId) : undefined;
    const dims: [number, number, number] =
      cat?.dimensions ?? customPropDimensions.get(prop.id) ?? [0.35, 0.35, 0.35];
    entities.set(prop.id, resolvePlacement(prop.id, "prop", prop.placement, dims));
  }

  // 3. Solve surface-mounted props
  for (const prop of deferredSurfaceProps) {
    const cat = prop.source.type === "catalog" ? findCatalogProp(prop.source.assetId) : undefined;
    const dims: [number, number, number] =
      cat?.dimensions ?? customPropDimensions.get(prop.id) ?? [0.35, 0.35, 0.35];
    entities.set(prop.id, resolvePlacement(prop.id, "prop", prop.placement, dims));
  }

  return { entities };
}
