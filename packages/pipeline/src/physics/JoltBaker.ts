import {
  encodeTakeBuffer,
  type PhysicsBakeSpecV1,
  PhysicsBakeSpecV1Schema,
  type TakeEntityDescriptor,
} from "@mehan-studio/schema";

function seededJitter(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5) * 2.0;
}

function degToQuat(rxDeg: number, ryDeg: number, rzDeg: number): [number, number, number, number] {
  const rx = (rxDeg * Math.PI) / 360;
  const ry = (ryDeg * Math.PI) / 360;
  const rz = (rzDeg * Math.PI) / 360;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

type JoltInitFn = (typeof import("jolt-physics/wasm-compat"))["default"];
let cachedJoltPromise: ReturnType<JoltInitFn> | null = null;

async function getJoltModule(): Promise<Awaited<ReturnType<JoltInitFn>>> {
  if (!cachedJoltPromise) {
    const mod = await import("jolt-physics/wasm-compat");
    cachedJoltPromise = mod.default();
  }
  return cachedJoltPromise;
}

/**
 * Deterministic `jolt-physics` WASM baker (`physics-spec.json` -> aligned `MSTK` v1 `.f32.bin`).
 * - Expands `glass_pane` bodies into a seeded grid of individual shatterable `glass_shard` rigid bodies!
 * - Strictly clones WebIDL `[Value]` `BodyID` handles via `new Jolt.BodyID(rawId.GetIndexAndSequenceNumber())`
 *   (invariance proven in Phase 0 Spike `U-06`).
 */
export async function bakeJoltPhysicsSpec(rawSpec: PhysicsBakeSpecV1): Promise<Uint8Array> {
  const spec = PhysicsBakeSpecV1Schema.parse(rawSpec);
  const Jolt = await getJoltModule();

  const LAYER_NON_MOVING = 0;
  const LAYER_MOVING = 1;
  const NUM_OBJECT_LAYERS = 2;

  const objectFilter = new Jolt.ObjectLayerPairFilterTable(NUM_OBJECT_LAYERS);
  objectFilter.EnableCollision(LAYER_NON_MOVING, LAYER_MOVING);
  objectFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);

  const bpInterface = new Jolt.BroadPhaseLayerInterfaceTable(NUM_OBJECT_LAYERS, 2);
  const bpNonMoving = new Jolt.BroadPhaseLayer(0);
  const bpMoving = new Jolt.BroadPhaseLayer(1);
  bpInterface.MapObjectToBroadPhaseLayer(LAYER_NON_MOVING, bpNonMoving);
  bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);

  const objectVsBpFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
    bpInterface,
    2,
    objectFilter,
    NUM_OBJECT_LAYERS,
  );

  const settings = new Jolt.JoltSettings();
  settings.mMaxWorkerThreads = 0; // Bitwise single-thread determinism
  settings.mObjectLayerPairFilter = objectFilter;
  settings.mBroadPhaseLayerInterface = bpInterface;
  settings.mObjectVsBroadPhaseLayerFilter = objectVsBpFilter;

  const jolt = new Jolt.JoltInterface(settings);
  Jolt.destroy(settings);

  const physicsSystem = jolt.GetPhysicsSystem();
  const bodyInterface = physicsSystem.GetBodyInterface();

  // Static ground plane at y = 0
  const floorHalf = new Jolt.Vec3(40, 0.5, 40);
  const floorShape = new Jolt.BoxShape(floorHalf, 0.02);
  const floorPos = new Jolt.RVec3(0, -0.5, 0);
  const floorRot = new Jolt.Quat(0, 0, 0, 1);
  const floorBcs = new Jolt.BodyCreationSettings(
    floorShape,
    floorPos,
    floorRot,
    Jolt.EMotionType_Static,
    LAYER_NON_MOVING,
  );
  const rawFloorId = bodyInterface.CreateAndAddBody(floorBcs, Jolt.EActivation_DontActivate);
  const floorId = new Jolt.BodyID(rawFloorId.GetIndexAndSequenceNumber());
  Jolt.destroy(floorBcs);
  Jolt.destroy(floorPos);
  Jolt.destroy(floorRot);
  Jolt.destroy(floorHalf);

  const entities: TakeEntityDescriptor[] = [];
  const dynamicBodyIds: InstanceType<typeof Jolt.BodyID>[] = [];
  const logicalIdToBodyIndices = new Map<string, number[]>();

  const spawnSingleBody = (opts: {
    id: string;
    logicalGroupId: string;
    kind: TakeEntityDescriptor["kind"];
    archetypeId: string;
    dimensions: [number, number, number];
    position: [number, number, number];
    rotationDeg: [number, number, number];
    isStatic: boolean;
    colorHex?: number;
  }) => {
    const [w, h, d] = opts.dimensions;
    const half = new Jolt.Vec3(Math.max(0.03, w * 0.5), Math.max(0.03, h * 0.5), Math.max(0.03, d * 0.5));
    const shape = new Jolt.BoxShape(half, 0.01);
    const pos = new Jolt.RVec3(opts.position[0], opts.position[1], opts.position[2]);
    const [qx, qy, qz, qw] = degToQuat(...opts.rotationDeg);
    const rot = new Jolt.Quat(qx, qy, qz, qw);

    const bcs = new Jolt.BodyCreationSettings(
      shape,
      pos,
      rot,
      opts.isStatic ? Jolt.EMotionType_Static : Jolt.EMotionType_Dynamic,
      opts.isStatic ? LAYER_NON_MOVING : LAYER_MOVING,
    );
    const rawId = bodyInterface.CreateAndAddBody(
      bcs,
      opts.isStatic ? Jolt.EActivation_DontActivate : Jolt.EActivation_Activate,
    );
    const ownedId = new Jolt.BodyID(rawId.GetIndexAndSequenceNumber());

    Jolt.destroy(bcs);
    Jolt.destroy(pos);
    Jolt.destroy(rot);
    Jolt.destroy(half);

    const idx = dynamicBodyIds.length;
    dynamicBodyIds.push(ownedId);
    entities.push({
      id: opts.id,
      kind: opts.kind,
      archetypeId: opts.archetypeId,
      colorHex: opts.colorHex,
      dimensions: opts.dimensions,
    });

    const list = logicalIdToBodyIndices.get(opts.logicalGroupId) ?? [];
    list.push(idx);
    logicalIdToBodyIndices.set(opts.logicalGroupId, list);
  };

  for (let bIdx = 0; bIdx < spec.bodies.length; bIdx += 1) {
    const b = spec.bodies[bIdx]!;
    if (b.kind === "glass_pane") {
      // Subdivide glass_pane into a 3x3 shatterable shard grid with seeded micro-variation
      const cols = 3;
      const rows = 3;
      const shardW = b.dimensions[0] / cols;
      const shardH = b.dimensions[1] / rows;
      const shardD = Math.max(0.04, b.dimensions[2]);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const jitterX = seededJitter(spec.seed, bIdx * 100 + r * 10 + c) * 0.004;
          const localX = (c - (cols - 1) * 0.5) * shardW + jitterX;
          const localY = (r - (rows - 1) * 0.5) * shardH;
          spawnSingleBody({
            id: `${b.id}-shard-${r}-${c}`,
            logicalGroupId: b.id,
            kind: "glass_shard",
            archetypeId: b.archetypeId,
            dimensions: [shardW * 0.96, shardH * 0.96, shardD],
            position: [
              b.initialTransform.position[0] + localX,
              b.initialTransform.position[1] + localY,
              b.initialTransform.position[2],
            ],
            rotationDeg: b.initialTransform.rotationDeg,
            isStatic: b.mass === 0,
            colorHex: b.colorHex,
          });
        }
      }
    } else {
      const mappedKind: TakeEntityDescriptor["kind"] =
        b.kind === "ragdoll" ? "ragdoll_bone" : b.kind === "vehicle" ? "vehicle" : "prop";
      spawnSingleBody({
        id: b.id,
        logicalGroupId: b.id,
        kind: mappedKind,
        archetypeId: b.archetypeId,
        dimensions: b.dimensions,
        position: b.initialTransform.position,
        rotationDeg: b.initialTransform.rotationDeg,
        isStatic: b.mass === 0,
        colorHex: b.colorHex,
      });
    }
  }

  physicsSystem.OptimizeBroadPhase();

  const fps = spec.fps;
  const frameCount = Math.max(1, Math.ceil(spec.durationSec * fps));
  const entityCount = entities.length;
  const frames = new Float32Array(frameCount * entityCount * 7);
  const dt = 1 / fps;

  // Map impulses to exact frame indices
  const impulsesByFrame = new Map<number, typeof spec.impulses>();
  for (const imp of spec.impulses) {
    const fIdx = Math.max(0, Math.min(frameCount - 1, Math.round(imp.atSec * fps)));
    const arr = impulsesByFrame.get(fIdx) ?? [];
    arr.push(imp);
    impulsesByFrame.set(fIdx, arr);
  }

  const outPos = new Jolt.RVec3(0, 0, 0);
  const outRot = new Jolt.Quat(0, 0, 0, 1);

  for (let f = 0; f < frameCount; f += 1) {
    const frameImpulses = impulsesByFrame.get(f);
    if (frameImpulses) {
      for (const imp of frameImpulses) {
        const targetIndices = logicalIdToBodyIndices.get(imp.targetId) ?? [];
        for (let sub = 0; sub < targetIndices.length; sub += 1) {
          const bid = dynamicBodyIds[targetIndices[sub]!]!;
          const spreadX = targetIndices.length > 1 ? seededJitter(spec.seed, f * 31 + sub) * 1.5 : 0;
          const spreadY = targetIndices.length > 1 ? seededJitter(spec.seed + 7, f * 31 + sub) * 1.5 : 0;
          const vel = new Jolt.Vec3(
            imp.impulseVec3[0] + spreadX,
            imp.impulseVec3[1] + spreadY,
            imp.impulseVec3[2],
          );
          bodyInterface.AddLinearVelocity(bid, vel);
          Jolt.destroy(vel);
        }
      }
    }

    jolt.Step(dt, 1);

    for (let e = 0; e < entityCount; e += 1) {
      const bid = dynamicBodyIds[e]!;
      bodyInterface.GetPositionAndRotation(bid, outPos, outRot);
      const base = (f * entityCount + e) * 7;
      // Quantize to 1e-6 for cross-platform float consistency
      frames[base] = Math.round(outPos.GetX() * 1e6) / 1e6;
      frames[base + 1] = Math.round(outPos.GetY() * 1e6) / 1e6;
      frames[base + 2] = Math.round(outPos.GetZ() * 1e6) / 1e6;
      frames[base + 3] = Math.round(outRot.GetX() * 1e6) / 1e6;
      frames[base + 4] = Math.round(outRot.GetY() * 1e6) / 1e6;
      frames[base + 5] = Math.round(outRot.GetZ() * 1e6) / 1e6;
      frames[base + 6] = Math.round(outRot.GetW() * 1e6) / 1e6;
    }
  }

  Jolt.destroy(outPos);
  Jolt.destroy(outRot);

  for (const bid of dynamicBodyIds) {
    bodyInterface.RemoveBody(bid);
    bodyInterface.DestroyBody(bid);
    Jolt.destroy(bid);
  }
  bodyInterface.RemoveBody(floorId);
  bodyInterface.DestroyBody(floorId);
  Jolt.destroy(floorId);
  Jolt.destroy(jolt);

  return encodeTakeBuffer({ fps, frameCount, entities, frames });
}
