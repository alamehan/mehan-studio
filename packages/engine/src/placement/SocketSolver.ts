import { findCatalogProp, matchUniversalCatalogArchetype } from "@mehan-studio/assets-core";
import type { SceneDocumentV1, SemanticPlacement } from "@mehan-studio/schema";
import * as THREE from "three";
import {
  getOrParseCatalogGlbTemplate,
  resolveSand3dRuntimeAssetId,
} from "../world/ArticulatedGlb.js";

export interface NamedSocketSpec {
  position: [number, number, number];
  rotationDeg?: [number, number, number];
}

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
  carrierId?: string;
  socketName?: string;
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
 * for all cast members and props, honoring named catalog/custom `sockets` and `prop.scale`.
 * Runs identically in headless Node (`MathSafeZoneLinter`) and WebGL (`StageRuntime`).
 */
export function solveScenePlacements(
  scene: SceneDocumentV1,
  customPropDimensions: ReadonlyMap<string, [number, number, number]> = new Map(),
  customPropSockets: ReadonlyMap<string, Record<string, NamedSocketSpec>> = new Map(),
): SolvedSceneLayout {
  const entities = new Map<string, SolvedEntityPlacement>();
  const entitySockets = new Map<string, Record<string, NamedSocketSpec>>();

  const resolvePlacement = (
    id: string,
    kind: "actor" | "prop",
    placement: SemanticPlacement,
    dims: [number, number, number],
    entityScale = 1,
  ): SolvedEntityPlacement => {
    if (placement.mode === "ground") {
      const pos: [number, number, number] = [placement.x, 0, placement.z];
      return {
        id,
        kind,
        mode: "ground",
        position: pos,
        rotationDeg: [0, placement.yawDeg, 0],
        scale: entityScale,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, entityScale),
        expectedSupportY: 0,
      };
    }

    if (placement.mode === "manual") {
      const pos = placement.position;
      const finalScale = placement.scale * entityScale;
      return {
        id,
        kind,
        mode: "manual",
        position: pos,
        rotationDeg: placement.rotationDeg,
        scale: finalScale,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, finalScale),
        expectedSupportY: null,
      };
    }

    if (placement.mode === "surface") {
      const target = entities.get(placement.targetId);
      if (!target) {
        const fallbackPos: [number, number, number] = [
          placement.offsetXZ[0],
          0,
          placement.offsetXZ[1],
        ];
        return {
          id,
          kind,
          mode: "surface",
          position: fallbackPos,
          rotationDeg: [0, 0, 0],
          scale: entityScale,
          dimensions: dims,
          worldBox: makeAabbFromBottomOrigin(fallbackPos, dims, entityScale),
          expectedSupportY: 0,
          carrierId: placement.targetId,
        };
      }

      const targetSockets = entitySockets.get(placement.targetId);
      const requestedSocket = placement.socket ?? "top_surface";
      const matchedSocket =
        targetSockets?.[requestedSocket] ?? targetSockets?.["top_surface"];
      const resolvedSocketName = targetSockets?.[requestedSocket]
        ? requestedSocket
        : targetSockets?.["top_surface"]
          ? "top_surface"
          : undefined;

      const sockLocalX = matchedSocket ? matchedSocket.position[0] * target.scale : 0;
      const supportY = matchedSocket
        ? target.position[1] + matchedSocket.position[1] * target.scale
        : target.worldBox.max.y;
      const sockLocalZ = matchedSocket ? matchedSocket.position[2] * target.scale : 0;
      const sockRotDeg = matchedSocket?.rotationDeg ?? [0, 0, 0];

      const targetW = target.dimensions[0] * target.scale;
      const targetD = target.dimensions[2] * target.scale;
      let alignX = 0;
      let alignZ = 0;
      if (placement.align === "left") alignX = -targetW * 0.28;
      if (placement.align === "right") alignX = targetW * 0.28;
      if (placement.align === "front") alignZ = targetD * 0.24;
      if (placement.align === "back") alignZ = -targetD * 0.24;

      const localX = sockLocalX + alignX + placement.offsetXZ[0];
      const localZ = sockLocalZ + alignZ + placement.offsetXZ[1];
      const yawRad = (target.rotationDeg[1] * Math.PI) / 180;
      const worldX = target.position[0] + localX * Math.cos(yawRad) + localZ * Math.sin(yawRad);
      const worldZ = target.position[2] - localX * Math.sin(yawRad) + localZ * Math.cos(yawRad);

      const pos: [number, number, number] = [worldX, supportY, worldZ];
      return {
        id,
        kind,
        mode: "surface",
        position: pos,
        rotationDeg: [
          target.rotationDeg[0] + (sockRotDeg[0] ?? 0),
          target.rotationDeg[1] + (sockRotDeg[1] ?? 0),
          target.rotationDeg[2] + (sockRotDeg[2] ?? 0),
        ],
        scale: entityScale,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, entityScale),
        expectedSupportY: supportY,
        carrierId: placement.targetId,
        socketName: resolvedSocketName,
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
      scale: entityScale,
      dimensions: dims,
      worldBox: makeAabbFromBottomOrigin(pos, dims, entityScale),
      expectedSupportY: null,
    };
  };

  const resolvePropMeta = (
    prop: SceneDocumentV1["props"][number],
  ): {
    dims: [number, number, number];
    sockets: Record<string, NamedSocketSpec> | undefined;
  } => {
    if (prop.source.type === "catalog") {
      const cat = findCatalogProp(prop.source.assetId);
      return {
        dims: cat?.dimensions ?? customPropDimensions.get(prop.id) ?? [0.35, 0.35, 0.35],
        sockets: cat?.sockets ?? customPropSockets.get(prop.id),
      };
    }
    if (prop.source.type === "sand3d") {
      const runtimeId = resolveSand3dRuntimeAssetId(prop.source);
      const hydrated = getOrParseCatalogGlbTemplate(runtimeId);
      if (hydrated) {
        const w = Math.max(0.05, hydrated.boundsMax[0] - hydrated.boundsMin[0]);
        const h = Math.max(0.05, hydrated.boundsMax[1] - hydrated.boundsMin[1]);
        const d = Math.max(0.05, hydrated.boundsMax[2] - hydrated.boundsMin[2]);
        const topY = Math.max(0.05, hydrated.boundsMax[1]);
        return {
          dims: [w, h, d],
          sockets: {
            top_surface: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            center: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            left: { position: [-w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
            right: { position: [w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
          },
        };
      }
      const fallbackCat =
        (prop.source.fallbackAssetId ? findCatalogProp(prop.source.fallbackAssetId) : undefined) ??
        matchUniversalCatalogArchetype(prop.source.query);
      return {
        dims: fallbackCat.dimensions,
        sockets: fallbackCat.sockets,
      };
    }
    return {
      dims: customPropDimensions.get(prop.id) ?? [0.35, 0.35, 0.35],
      sockets: customPropSockets.get(prop.id),
    };
  };

  // 1. Pre-register prop sockets
  for (const prop of scene.props) {
    const { sockets } = resolvePropMeta(prop);
    if (sockets) {
      entitySockets.set(prop.id, sockets);
    }
  }

  // 2. Solve cast placements first
  for (const actor of scene.cast) {
    entities.set(
      actor.id,
      resolvePlacement(actor.id, "actor", actor.initialPlacement, ACTOR_DEFAULT_DIMS, 1),
    );
  }

  // 3. Iteratively solve non-surface and chained surface-mounted props in dependency order
  let pendingProps = [...scene.props];
  const maxPasses = Math.max(2, scene.props.length + 1);
  for (let pass = 0; pass < maxPasses && pendingProps.length > 0; pass += 1) {
    const nextPending: typeof scene.props = [];
    let progressed = false;

    for (const prop of pendingProps) {
      if (
        prop.placement.mode === "surface" &&
        !entities.has(prop.placement.targetId) &&
        pass < maxPasses - 1
      ) {
        nextPending.push(prop);
        continue;
      }
      const { dims } = resolvePropMeta(prop);
      const propScale = prop.scale ?? 1;
      entities.set(prop.id, resolvePlacement(prop.id, "prop", prop.placement, dims, propScale));
      progressed = true;
    }

    pendingProps = nextPending;
    if (!progressed && pendingProps.length > 0) {
      // Force fallback resolution on cyclic/missing targets in final sweep
      for (const prop of pendingProps) {
        const { dims } = resolvePropMeta(prop);
        entities.set(
          prop.id,
          resolvePlacement(prop.id, "prop", prop.placement, dims, prop.scale ?? 1),
        );
      }
      break;
    }
  }

  return { entities };
}
