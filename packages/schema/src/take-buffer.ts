import { z } from "zod";

export const TakeEntityKindSchema = z.enum([
  "prop",
  "vehicle",
  "ragdoll_bone",
  "glass_shard",
]);

export type TakeEntityKind = z.infer<typeof TakeEntityKindSchema>;

export const TakeEntityDescriptorSchema = z.object({
  id: z.string().min(1),
  kind: TakeEntityKindSchema,
  archetypeId: z.string().min(1),
  colorHex: z.number().int().min(0).max(0xffffff).optional(),
  dimensions: z.tuple([z.number(), z.number(), z.number()]).optional(),
});

export type TakeEntityDescriptor = z.infer<typeof TakeEntityDescriptorSchema>;

const MstkHeaderJsonSchema = z.object({
  entities: z.array(TakeEntityDescriptorSchema),
});

export interface TakeBufferInput {
  fps: number;
  frameCount: number;
  entities: readonly TakeEntityDescriptor[];
  /**
   * Length must equal `frameCount * entities.length * 7` (`[px, py, pz, qx, qy, qz, qw]`).
   */
  frames: Float32Array;
}

export interface DecodedTakeBuffer {
  version: 1;
  fps: number;
  frameCount: number;
  entityCount: number;
  entities: TakeEntityDescriptor[];
  frames: Float32Array;
}

export interface SampledTransform {
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

const MSTK_MAGIC_0 = 0x4d; // 'M'
const MSTK_MAGIC_1 = 0x53; // 'S'
const MSTK_MAGIC_2 = 0x54; // 'T'
const MSTK_MAGIC_3 = 0x4b; // 'K'
const FIXED_HEADER_BYTES = 24;
const FLOATS_PER_TRANSFORM = 7;

/**
 * Encodes simulation transforms into the aligned `MSTK` v1 binary format (`takes/*.f32.bin`).
 * Header JSON is UTF-8 encoded with explicit `rawHeaderUtf8ByteLength` and padded with `0x20`
 * spaces to a 4-byte boundary so the trailing `Float32Array` payload is 4-byte aligned.
 */
export function encodeTakeBuffer(input: TakeBufferInput): Uint8Array {
  const entityCount = input.entities.length;
  const expectedFloats = input.frameCount * entityCount * FLOATS_PER_TRANSFORM;
  if (input.frames.length !== expectedFloats) {
    throw new RangeError(
      `TakeBuffer float length mismatch: expected ${expectedFloats} (${input.frameCount}f * ${entityCount}e * 7), received ${input.frames.length}`,
    );
  }
  if (!Number.isInteger(input.fps) || input.fps <= 0) {
    throw new RangeError(`Invalid fps: ${input.fps}`);
  }

  const headerJsonBytes = new TextEncoder().encode(
    JSON.stringify({ entities: input.entities }),
  );
  const rawLen = headerJsonBytes.byteLength;
  const paddedLen = (rawLen + 3) & ~3;
  const payloadOffset = FIXED_HEADER_BYTES + paddedLen;
  const payloadByteLength = expectedFloats * 4;

  const totalBytes = payloadOffset + payloadByteLength;
  const buffer = new ArrayBuffer(totalBytes);
  const u8 = new Uint8Array(buffer);
  const view = new DataView(buffer);

  u8[0] = MSTK_MAGIC_0;
  u8[1] = MSTK_MAGIC_1;
  u8[2] = MSTK_MAGIC_2;
  u8[3] = MSTK_MAGIC_3;
  view.setUint32(4, 1, true); // version = 1
  view.setUint32(8, input.fps, true);
  view.setUint32(12, input.frameCount, true);
  view.setUint32(16, entityCount, true);
  view.setUint32(20, rawLen, true);

  u8.set(headerJsonBytes, FIXED_HEADER_BYTES);
  for (let p = rawLen; p < paddedLen; p += 1) {
    u8[FIXED_HEADER_BYTES + p] = 0x20; // ASCII space padding
  }

  // Write little-endian float32 payload directly into aligned region
  const outFloats = new Float32Array(buffer, payloadOffset, expectedFloats);
  outFloats.set(input.frames);

  return u8;
}

/**
 * Decodes an `MSTK` v1 binary buffer safely even when `u8` originates from an unaligned
 * Node.js `Buffer` slab (`u8.byteOffset % 4 !== 0`).
 */
export function decodeTakeBuffer(u8: Uint8Array): DecodedTakeBuffer {
  if (u8.byteLength < FIXED_HEADER_BYTES) {
    throw new Error(`Invalid MSTK buffer: byteLength ${u8.byteLength} < 24`);
  }
  if (
    u8[0] !== MSTK_MAGIC_0 ||
    u8[1] !== MSTK_MAGIC_1 ||
    u8[2] !== MSTK_MAGIC_2 ||
    u8[3] !== MSTK_MAGIC_3
  ) {
    throw new Error("Invalid MSTK magic header (expected 'MSTK').");
  }

  const headerView = new DataView(u8.buffer, u8.byteOffset, FIXED_HEADER_BYTES);
  const version = headerView.getUint32(4, true);
  if (version !== 1) {
    throw new Error(`Unsupported MSTK version: ${version}`);
  }

  const fps = headerView.getUint32(8, true);
  const frameCount = headerView.getUint32(12, true);
  const entityCount = headerView.getUint32(16, true);
  const rawLen = headerView.getUint32(20, true);
  const paddedLen = (rawLen + 3) & ~3;
  const payloadOffset = FIXED_HEADER_BYTES + paddedLen;
  const expectedFloats = frameCount * entityCount * FLOATS_PER_TRANSFORM;
  const expectedTotalBytes = payloadOffset + expectedFloats * 4;

  if (u8.byteLength < expectedTotalBytes) {
    throw new RangeError(
      `Truncated MSTK buffer: expected ${expectedTotalBytes} bytes, received ${u8.byteLength}`,
    );
  }

  // Verify padding bytes are strictly 0x20
  for (let p = rawLen; p < paddedLen; p += 1) {
    if (u8[FIXED_HEADER_BYTES + p] !== 0x20) {
      throw new Error(`Corrupted MSTK header padding at offset ${FIXED_HEADER_BYTES + p}`);
    }
  }

  const jsonSlice = u8.subarray(FIXED_HEADER_BYTES, FIXED_HEADER_BYTES + rawLen);
  const parsedHeader = MstkHeaderJsonSchema.parse(
    JSON.parse(new TextDecoder().decode(jsonSlice)),
  );
  if (parsedHeader.entities.length !== entityCount) {
    throw new Error(
      `MSTK entityCount header mismatch: header=${entityCount}, json=${parsedHeader.entities.length}`,
    );
  }

  const payloadSub = u8.subarray(payloadOffset, payloadOffset + expectedFloats * 4);
  const alignedBuffer =
    payloadSub.byteOffset % 4 === 0
      ? payloadSub.buffer
      : payloadSub.buffer.slice(
          payloadSub.byteOffset,
          payloadSub.byteOffset + payloadSub.byteLength,
        );
  const alignedByteOffset = payloadSub.byteOffset % 4 === 0 ? payloadSub.byteOffset : 0;
  const frames = new Float32Array(alignedBuffer, alignedByteOffset, expectedFloats);

  return {
    version: 1,
    fps,
    frameCount,
    entityCount,
    entities: parsedHeader.entities,
    frames,
  };
}

/**
 * Samples an entity's `[px, py, pz]` + `[qx, qy, qz, qw]` at arbitrary `timeSec` in O(1)
 * using linear position interpolation and shortest-path quaternion slerp.
 */
export function sampleTakeEntityAt(
  take: DecodedTakeBuffer,
  entityIndex: number,
  timeSec: number,
): SampledTransform {
  if (entityIndex < 0 || entityIndex >= take.entityCount) {
    throw new RangeError(`Entity index ${entityIndex} out of bounds (0..${take.entityCount - 1})`);
  }
  if (take.frameCount === 0) {
    return { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
  }

  const clampedFrameFloat = Math.max(0, Math.min(take.frameCount - 1, timeSec * take.fps));
  const f0 = Math.floor(clampedFrameFloat);
  const f1 = Math.min(take.frameCount - 1, f0 + 1);
  const alpha = clampedFrameFloat - f0;

  const stride = take.entityCount * FLOATS_PER_TRANSFORM;
  const base0 = f0 * stride + entityIndex * FLOATS_PER_TRANSFORM;
  const base1 = f1 * stride + entityIndex * FLOATS_PER_TRANSFORM;
  const d = take.frames;

  const px = d[base0]! + (d[base1]! - d[base0]!) * alpha;
  const py = d[base0 + 1]! + (d[base1 + 1]! - d[base0 + 1]!) * alpha;
  const pz = d[base0 + 2]! + (d[base1 + 2]! - d[base0 + 2]!) * alpha;

  const q0x = d[base0 + 3]!;
  const q0y = d[base0 + 4]!;
  const q0z = d[base0 + 5]!;
  const q0w = d[base0 + 6]!;

  let q1x = d[base1 + 3]!;
  let q1y = d[base1 + 4]!;
  let q1z = d[base1 + 5]!;
  let q1w = d[base1 + 6]!;

  let cosHalfTheta = q0x * q1x + q0y * q1y + q0z * q1z + q0w * q1w;
  if (cosHalfTheta < 0) {
    cosHalfTheta = -cosHalfTheta;
    q1x = -q1x;
    q1y = -q1y;
    q1z = -q1z;
    q1w = -q1w;
  }

  let rx: number;
  let ry: number;
  let rz: number;
  let rw: number;

  if (cosHalfTheta >= 0.9995) {
    rx = q0x + (q1x - q0x) * alpha;
    ry = q0y + (q1y - q0y) * alpha;
    rz = q0z + (q1z - q0z) * alpha;
    rw = q0w + (q1w - q0w) * alpha;
  } else {
    const halfTheta = Math.acos(cosHalfTheta);
    const sinHalfTheta = Math.sqrt(1.0 - cosHalfTheta * cosHalfTheta);
    const ratioA = Math.sin((1 - alpha) * halfTheta) / sinHalfTheta;
    const ratioB = Math.sin(alpha * halfTheta) / sinHalfTheta;
    rx = q0x * ratioA + q1x * ratioB;
    ry = q0y * ratioA + q1y * ratioB;
    rz = q0z * ratioA + q1z * ratioB;
    rw = q0w * ratioA + q1w * ratioB;
  }

  const len = Math.hypot(rx, ry, rz, rw) || 1;
  return {
    position: [px, py, pz],
    quaternion: [rx / len, ry / len, rz / len, rw / len],
  };
}
