import { findCatalogProp, matchUniversalCatalogArchetype } from "@mehan-studio/assets-core";
import {
  type PropSpec,
  type ResolvedStorySceneAct,
  resolveEffectiveSceneActs,
  type SceneDocumentV1,
  type SemanticPlacement,
} from "@mehan-studio/schema";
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
  visible?: boolean;
  isWalking?: boolean;
  isSeated?: boolean;
  frontYawOffsetDeg?: number;
}

export interface SolvedSceneLayout {
  entities: Map<string, SolvedEntityPlacement>;
}

const ACTOR_DEFAULT_DIMS: [number, number, number] = [0.46, 1.72, 0.34];
const ACTOR_SEATED_DIMS: [number, number, number] = [0.48, 0.85, 0.52];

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

function isWatercraftProp(prop: PropSpec): boolean {
  const rx = /(?:^|[-_\s])(sailboat|boat|ship|canoe|kayak|yacht|ferry|raft)(?:$|[-_\s])/i;
  if (prop.source.type === "catalog") {
    return rx.test(prop.source.assetId);
  }
  if (prop.source.type === "sand3d") {
    return rx.test(prop.source.query) || rx.test(prop.source.entryId ?? "");
  }
  return rx.test(prop.id);
}

function easeInOutSine(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  return -(Math.cos(Math.PI * clamped) - 1) * 0.5;
}

/**
 * Deterministically solves semantic placements (`ground`, `surface`, `hold`, `manual`)
 * and optional `walkTo` character locomotion for a specific `ResolvedStorySceneAct`.
 */
export function solveActPlacements(
  scene: SceneDocumentV1,
  act: ResolvedStorySceneAct,
  actLocalSec = 0,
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
    watercraftOnCoast = false,
  ): SolvedEntityPlacement => {
    if (placement.mode === "ground") {
      // On `coastal_water`, seat watercraft onto the water plane (`y = -0.19m`) and clear the left grassy headland
      const supportY = watercraftOnCoast ? -0.19 : 0;
      const effectiveZ =
        watercraftOnCoast && placement.x < 0.65 && placement.z > -3.7
          ? -3.85
          : placement.z;
      const pos: [number, number, number] = [placement.x, supportY, effectiveZ];
      return {
        id,
        kind,
        mode: "ground",
        position: pos,
        rotationDeg: [0, placement.yawDeg, 0],
        scale: entityScale,
        dimensions: dims,
        worldBox: makeAabbFromBottomOrigin(pos, dims, entityScale),
        expectedSupportY: supportY,
        visible: true,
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
        visible: true,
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
          visible: true,
        };
      }

      const targetSockets = entitySockets.get(placement.targetId);
      const defaultSocketForKind =
        kind === "actor" && targetSockets?.["seat"] ? "seat" : "top_surface";
      const requestedSocket = placement.socket ?? defaultSocketForKind;
      const matchedSocket =
        targetSockets?.[requestedSocket] ??
        (kind === "actor" ? targetSockets?.["seat"] : undefined) ??
        targetSockets?.["top_surface"];
      const resolvedSocketName = targetSockets?.[requestedSocket]
        ? requestedSocket
        : kind === "actor" && targetSockets?.["seat"]
          ? "seat"
          : targetSockets?.["top_surface"]
            ? "top_surface"
            : undefined;
      const isActorSeated = kind === "actor" && resolvedSocketName === "seat";
      const effectiveDims = isActorSeated ? ACTOR_SEATED_DIMS : dims;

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
        dimensions: effectiveDims,
        worldBox: makeAabbFromBottomOrigin(pos, effectiveDims, entityScale),
        expectedSupportY: supportY,
        carrierId: placement.targetId,
        socketName: resolvedSocketName,
        visible: true,
        ...(isActorSeated ? { isSeated: true } : {}),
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
      visible: holder?.visible ?? true,
    };
  };

  const resolvePropMeta = (
    prop: PropSpec,
  ): {
    dims: [number, number, number];
    sockets: Record<string, NamedSocketSpec> | undefined;
    frontYawOffsetDeg?: number;
  } => {
    if (prop.source.type === "catalog") {
      const cat = findCatalogProp(prop.source.assetId);
      const hydrated = getOrParseCatalogGlbTemplate(prop.source.assetId);
      if (cat) {
        return {
          dims: cat.dimensions,
          sockets: cat.sockets,
          frontYawOffsetDeg: cat.frontYawOffsetDeg ?? hydrated?.frontYawOffsetDeg,
        };
      }
      if (hydrated) {
        const w = Math.max(0.05, hydrated.boundsMax[0] - hydrated.boundsMin[0]);
        const h = Math.max(0.05, hydrated.boundsMax[1] - hydrated.boundsMin[1]);
        const d = Math.max(0.05, hydrated.boundsMax[2] - hydrated.boundsMin[2]);
        const topY = Math.max(0.05, hydrated.boundsMax[1]);
        return {
          dims: [w, h, d] as [number, number, number],
          frontYawOffsetDeg: hydrated.frontYawOffsetDeg,
          sockets: {
            top_surface: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            center: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            left: { position: [-w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
            right: { position: [w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
            interior: { position: [0, Math.max(0.05, h * 0.25), 0], rotationDeg: [0, 0, 0] },
          },
        };
      }
      return {
        dims: customPropDimensions.get(prop.id) ?? ([0.35, 0.35, 0.35] as [number, number, number]),
        sockets: customPropSockets.get(prop.id),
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
          dims: [w, h, d] as [number, number, number],
          frontYawOffsetDeg: hydrated.frontYawOffsetDeg,
          sockets: {
            top_surface: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            center: { position: [0, topY, 0], rotationDeg: [0, 0, 0] },
            left: { position: [-w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
            right: { position: [w * 0.28, topY, 0], rotationDeg: [0, 0, 0] },
            interior: { position: [0, Math.max(0.05, h * 0.25), 0], rotationDeg: [0, 0, 0] },
          },
        };
      }
      const fallbackCat =
        (prop.source.fallbackAssetId ? findCatalogProp(prop.source.fallbackAssetId) : undefined) ??
        matchUniversalCatalogArchetype(prop.source.query);
      return {
        dims: fallbackCat.dimensions,
        sockets: fallbackCat.sockets,
        frontYawOffsetDeg: fallbackCat.frontYawOffsetDeg,
      };
    }
    return {
      dims: customPropDimensions.get(prop.id) ?? [0.35, 0.35, 0.35],
      sockets: customPropSockets.get(prop.id),
    };
  };

  // 1. Pre-register prop sockets for this scene act
  for (const prop of act.props) {
    const { sockets } = resolvePropMeta(prop);
    if (sockets) {
      entitySockets.set(prop.id, sockets);
    }
  }

  // 2. Solve non-surface ground/manual props first so actors seated on a surface (`seat` socket) can reference chairs/benches!
  const nonActorDependentProps = act.props.filter((p) => p.placement.mode !== "hold");
  let pendingProps = [...nonActorDependentProps];
  const maxPasses = Math.max(2, pendingProps.length + 1);
  for (let pass = 0; pass < maxPasses && pendingProps.length > 0; pass += 1) {
    const nextPending: PropSpec[] = [];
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
      const { dims, frontYawOffsetDeg } = resolvePropMeta(prop);
      const propScale = prop.scale ?? 1;
      const watercraftOnCoast =
        act.environment.builder === "coastal_water" && isWatercraftProp(prop);
      const solved = resolvePlacement(
        prop.id,
        "prop",
        prop.placement,
        dims,
        propScale,
        watercraftOnCoast,
      );
      if (frontYawOffsetDeg !== undefined) solved.frontYawOffsetDeg = frontYawOffsetDeg;
      entities.set(prop.id, solved);
      progressed = true;
    }

    pendingProps = nextPending;
    if (!progressed && pendingProps.length > 0) {
      for (const prop of pendingProps) {
        const { dims, frontYawOffsetDeg } = resolvePropMeta(prop);
        const watercraftOnCoast =
          act.environment.builder === "coastal_water" && isWatercraftProp(prop);
        const solved = resolvePlacement(
          prop.id,
          "prop",
          prop.placement,
          dims,
          prop.scale ?? 1,
          watercraftOnCoast,
        );
        if (frontYawOffsetDeg !== undefined) solved.frontYawOffsetDeg = frontYawOffsetDeg;
        entities.set(prop.id, solved);
      }
      break;
    }
  }

  // 3. Solve cast placements (including `walkTo` deterministic stage locomotion!)
  for (const actor of scene.cast) {
    const block = act.castBlocks.get(actor.id) ?? {
      actorId: actor.id,
      placement: actor.initialPlacement,
      visible: true,
    };
    let actorDims: [number, number, number] = ACTOR_DEFAULT_DIMS;
    if (actor.rigStyle === "custom_glb" && actor.assetId) {
      const cat = findCatalogProp(actor.assetId);
      const tpl = getOrParseCatalogGlbTemplate(actor.assetId);
      if (cat?.dimensions) {
        actorDims = cat.dimensions;
      } else if (tpl) {
        actorDims = [
          Math.max(0.2, tpl.boundsMax[0] - tpl.boundsMin[0]),
          Math.max(0.4, tpl.boundsMax[1] - tpl.boundsMin[1]),
          Math.max(0.2, tpl.boundsMax[2] - tpl.boundsMin[2]),
        ];
      }
    }
    const baseSolved = resolvePlacement(actor.id, "actor", block.placement, actorDims, 1);
    baseSolved.visible = block.visible;

    if (block.walkTo && block.visible) {
      const delay = block.walkTo.delaySec ?? 0;
      const dur = Math.max(0.2, block.walkTo.durationSec ?? 2.4);
      const rawU = (actLocalSec - delay) / dur;
      if (rawU > 0) {
        const u = easeInOutSine(rawU);
        const startX = baseSolved.position[0];
        const startZ = baseSolved.position[2];
        const nx = startX + (block.walkTo.x - startX) * u;
        const nz = startZ + (block.walkTo.z - startZ) * u;
        const dx = block.walkTo.x - startX;
        const dz = block.walkTo.z - startZ;
        const travelYawDeg =
          Math.hypot(dx, dz) > 0.04 ? (Math.atan2(dx, dz) * 180) / Math.PI : baseSolved.rotationDeg[1];
        const endYawDeg = block.walkTo.yawDeg ?? travelYawDeg;
        const activeYaw = rawU < 1 ? travelYawDeg : endYawDeg;

        baseSolved.position = [nx, baseSolved.position[1], nz];
        baseSolved.rotationDeg = [0, activeYaw, 0];
        baseSolved.worldBox = makeAabbFromBottomOrigin(
          baseSolved.position,
          actorDims,
          baseSolved.scale,
        );
        baseSolved.isWalking = rawU > 0.01 && rawU < 0.99;
      }
    }

    entities.set(actor.id, baseSolved);
  }

  // 4. Solve hand-held props after actors
  for (const prop of act.props) {
    if (prop.placement.mode !== "hold") continue;
    const { dims } = resolvePropMeta(prop);
    entities.set(
      prop.id,
      resolvePlacement(prop.id, "prop", prop.placement, dims, prop.scale ?? 1),
    );
  }

  return { entities };
}

/**
 * Backward-compatible scene layout solver (resolves Act 0 when `scenes[]` is present or root scene otherwise).
 */
export function solveScenePlacements(
  scene: SceneDocumentV1,
  customPropDimensions: ReadonlyMap<string, [number, number, number]> = new Map(),
  customPropSockets: ReadonlyMap<string, Record<string, NamedSocketSpec>> = new Map(),
): SolvedSceneLayout {
  const acts = resolveEffectiveSceneActs(scene);
  return solveActPlacements(scene, acts[0]!, 0, customPropDimensions, customPropSockets);
}
