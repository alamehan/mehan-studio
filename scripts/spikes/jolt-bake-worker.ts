import { createHash } from "node:crypto";
import { encodeTakeBuffer, type TakeEntityDescriptor } from "@mehan-studio/schema";
import initJolt from "jolt-physics/wasm-compat";

async function runDeterministicJoltBake(): Promise<void> {
  const Jolt = await initJolt();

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
  settings.mMaxWorkerThreads = 0; // Deterministic single-threaded stepping
  settings.mObjectLayerPairFilter = objectFilter;
  settings.mBroadPhaseLayerInterface = bpInterface;
  settings.mObjectVsBroadPhaseLayerFilter = objectVsBpFilter;

  const jolt = new Jolt.JoltInterface(settings);
  Jolt.destroy(settings);

  const physicsSystem = jolt.GetPhysicsSystem();
  const bodyInterface = physicsSystem.GetBodyInterface();

  // Static floor collider (clone WebIDL [Value] BodyID via GetIndexAndSequenceNumber() so it is owned!)
  const floorHalf = new Jolt.Vec3(25, 0.5, 25);
  const floorShape = new Jolt.BoxShape(floorHalf, 0.02);
  const floorPos = new Jolt.RVec3(0, -0.5, 0);
  const identityRot = new Jolt.Quat(0, 0, 0, 1);
  const floorSettings = new Jolt.BodyCreationSettings(
    floorShape,
    floorPos,
    identityRot,
    Jolt.EMotionType_Static,
    LAYER_NON_MOVING,
  );
  const rawFloorId = bodyInterface.CreateAndAddBody(floorSettings, Jolt.EActivation_DontActivate);
  const floorId = new Jolt.BodyID(rawFloorId.GetIndexAndSequenceNumber());
  Jolt.destroy(floorSettings);
  Jolt.destroy(floorPos);
  Jolt.destroy(floorHalf);

  // 20 dynamic rigid bodies (tower of glass shards + impacting vehicle-mass block)
  const entityCount = 20;
  const entities: TakeEntityDescriptor[] = [];
  const bodyIds: InstanceType<typeof Jolt.BodyID>[] = [];

  for (let i = 0; i < entityCount; i += 1) {
    const isProjectile = i === entityCount - 1;
    const hx = isProjectile ? 0.9 : 0.35;
    const hy = isProjectile ? 0.6 : 0.35;
    const hz = isProjectile ? 1.8 : 0.12;
    const shapeHalf = new Jolt.Vec3(hx, hy, hz);
    const shape = new Jolt.BoxShape(shapeHalf, 0.02);

    const row = Math.floor(i / 4);
    const col = i % 4;
    const px = isProjectile ? 0 : (col - 1.5) * 0.78;
    const py = isProjectile ? 1.2 : 0.4 + row * 0.75;
    const pz = isProjectile ? 6.0 : 0;

    const pos = new Jolt.RVec3(px, py, pz);
    const bcs = new Jolt.BodyCreationSettings(
      shape,
      pos,
      identityRot,
      Jolt.EMotionType_Dynamic,
      LAYER_MOVING,
    );
    const rawId = bodyInterface.CreateAndAddBody(bcs, Jolt.EActivation_Activate);
    const id = new Jolt.BodyID(rawId.GetIndexAndSequenceNumber());
    Jolt.destroy(bcs);
    Jolt.destroy(pos);
    Jolt.destroy(shapeHalf);

    if (isProjectile) {
      const linVel = new Jolt.Vec3(0.25, 0.8, -18.5);
      const angVel = new Jolt.Vec3(0.4, 1.1, -0.3);
      bodyInterface.SetLinearAndAngularVelocity(id, linVel, angVel);
      Jolt.destroy(linVel);
      Jolt.destroy(angVel);
    }

    bodyIds.push(id);
    entities.push({
      id: isProjectile ? "sedan-projectile" : `shard-${i.toString().padStart(2, "0")}`,
      kind: isProjectile ? "vehicle" : "glass_shard",
      archetypeId: isProjectile ? "rage-sedan" : "pane-shard",
      dimensions: [hx * 2, hy * 2, hz * 2],
    });
  }

  physicsSystem.OptimizeBroadPhase();

  const fps = 60;
  const frameCount = 180;
  const frames = new Float32Array(frameCount * entityCount * 7);
  const dt = 1 / fps;

  const outPos = new Jolt.RVec3(0, 0, 0);
  const outRot = new Jolt.Quat(0, 0, 0, 1);

  for (let f = 0; f < frameCount; f += 1) {
    jolt.Step(dt, 1);
    for (let e = 0; e < entityCount; e += 1) {
      const bid = bodyIds[e]!;
      bodyInterface.GetPositionAndRotation(bid, outPos, outRot);
      const base = (f * entityCount + e) * 7;
      frames[base] = outPos.GetX();
      frames[base + 1] = outPos.GetY();
      frames[base + 2] = outPos.GetZ();
      frames[base + 3] = outRot.GetX();
      frames[base + 4] = outRot.GetY();
      frames[base + 5] = outRot.GetZ();
      frames[base + 6] = outRot.GetW();
    }
  }

  Jolt.destroy(outPos);
  Jolt.destroy(outRot);
  Jolt.destroy(identityRot);

  const mstkBytes = encodeTakeBuffer({ fps, frameCount, entities, frames });
  const sha256 = createHash("sha256").update(mstkBytes).digest("hex");

  // Clean teardown of owned BodyID wrappers and bodies
  for (const bid of bodyIds) {
    bodyInterface.RemoveBody(bid);
    bodyInterface.DestroyBody(bid);
    Jolt.destroy(bid);
  }
  bodyInterface.RemoveBody(floorId);
  bodyInterface.DestroyBody(floorId);
  Jolt.destroy(floorId);
  Jolt.destroy(jolt);

  process.stdout.write(
    `${JSON.stringify({ sha256, byteLength: mstkBytes.byteLength, frameCount, entityCount })}\n`,
  );
}

runDeterministicJoltBake().catch((err) => {
  console.error(err);
  process.exit(1);
});
