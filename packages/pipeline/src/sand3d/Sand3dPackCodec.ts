import {
  closeSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { compileSand3dBundleToBankRecord } from "../asset-bank/LocalAssetBank.js";
import type { CompiledSand3dAssetBundle } from "./Sand3dHubClient.js";
import {
  classifySand3dVaultDomain,
  mapSand3dDomainToCatalogCategory,
  type Sand3dPackEntryMeta,
  type Sand3dPackTocV1,
  type Sand3dVaultDomainId,
  sanitizeSand3dShardAssetId,
} from "./Sand3dPackTypes.js";

export const SAND3D_PACK_MAGIC = 0x5033534d; // 'MS3P' little-endian (0x4d, 0x53, 0x33, 0x50)
export const SAND3D_PACK_HEADER_BYTES = 20;
export type Sand3dPackCompressionCodec = 1 | 2; // 1 = shuffle4 + brotliQ6, 2 = shuffle4 + deflateRaw9

/**
 * Rounds noisy sub-tenth-millimetre IEEE-754 Float32 mantissa tail bits inside a standard
 * glTF 2.0 `.glb` `BIN` chunk while keeping `componentType: 5126` (`FLOAT`) 100% standard.
 * Because IEEE-754 floats are sign-magnitude, clearing low mantissa bits always rounds toward 0,
 * preserving glTF accessor `min <= value <= max` invariants for both positive and negative coordinates.
 */
export function trimGlbFloat32Mantissas(glbBytes: Uint8Array): Buffer {
  const copy = Buffer.from(glbBytes.buffer, glbBytes.byteOffset, glbBytes.byteLength);
  if (copy.length < 28 || copy.readUInt32LE(0) !== 0x46546c67 || copy.readUInt32LE(4) !== 2) {
    return Buffer.from(copy);
  }
  const jsonChunkLen = copy.readUInt32LE(12);
  const jsonChunkType = copy.readUInt32LE(16);
  if (jsonChunkType !== 0x4e4f534a || 20 + jsonChunkLen + 8 > copy.length) {
    return Buffer.from(copy);
  }

  const out = Buffer.from(copy);
  const binChunkType = out.readUInt32LE(20 + jsonChunkLen + 4);
  if (binChunkType !== 0x004e4942) {
    return out;
  }
  const binStart = 20 + jsonChunkLen + 8;

  try {
    const gltf = JSON.parse(out.subarray(20, 20 + jsonChunkLen).toString("utf8")) as {
      accessors?: Array<{
        bufferView?: number;
        byteOffset?: number;
        componentType?: number;
        type?: string;
        min?: number[];
      }>;
      bufferViews?: Array<{
        byteOffset?: number;
        byteLength?: number;
        byteStride?: number;
      }>;
    };
    const accessors = gltf.accessors ?? [];
    const bufferViews = gltf.bufferViews ?? [];

    for (const acc of accessors) {
      if (acc.componentType !== 5126 || acc.bufferView === undefined) continue;
      const bv = bufferViews[acc.bufferView];
      if (!bv || !bv.byteLength || (bv.byteStride && bv.byteStride !== 12)) continue;
      const start = binStart + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      const end = Math.min(out.length, binStart + (bv.byteOffset ?? 0) + bv.byteLength);
      // 12-bit mantissa (~0.12mm on 1m prop) for positions, 10-bit mantissa (~0.001) for unit normals
      const mask = acc.type === "VEC3" && !acc.min ? 0xffffe000 : 0xfffff800;
      for (let off = start; off + 4 <= end; off += 4) {
        const u = out.readUInt32LE(off);
        if ((u & 0x7f800000) !== 0x7f800000) {
          out.writeUInt32LE((u & mask) >>> 0, off);
        }
      }
    }
  } catch {
    return out;
  }

  return out;
}

export function byteShuffle4(u8: Uint8Array): Buffer {
  const n = u8.byteLength;
  const q = Math.floor(n / 4);
  const out = Buffer.allocUnsafe(n);
  for (let i = 0; i < q; i += 1) {
    const base = i * 4;
    out[i] = u8[base]!;
    out[q + i] = u8[base + 1]!;
    out[2 * q + i] = u8[base + 2]!;
    out[3 * q + i] = u8[base + 3]!;
  }
  for (let r = q * 4; r < n; r += 1) {
    out[r] = u8[r]!;
  }
  return out;
}

export function byteUnshuffle4(u8: Uint8Array): Uint8Array {
  const n = u8.byteLength;
  const q = Math.floor(n / 4);
  const out = new Uint8Array(n);
  for (let i = 0; i < q; i += 1) {
    const base = i * 4;
    out[base] = u8[i]!;
    out[base + 1] = u8[q + i]!;
    out[base + 2] = u8[2 * q + i]!;
    out[base + 3] = u8[3 * q + i]!;
  }
  for (let r = q * 4; r < n; r += 1) {
    out[r] = u8[r]!;
  }
  return out;
}

function compressBlock(buf: Buffer, codec: Sand3dPackCompressionCodec): Buffer {
  if (codec === 2) {
    return zlib.deflateRawSync(buf, { level: 9 });
  }
  return zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
  });
}

function decompressBlock(buf: Buffer, codec: Sand3dPackCompressionCodec): Buffer {
  if (codec === 2) {
    return zlib.inflateRawSync(buf);
  }
  return zlib.brotliDecompressSync(buf);
}

export interface UnpackedSand3dShardItem
  extends Omit<
    Sand3dPackEntryMeta,
    | "offset"
    | "compLength"
    | "rawGlbLength"
    | "proxyOffset"
    | "proxyCompLength"
    | "proxyRawGlbLength"
  > {
  glbBytes: Uint8Array;
  glbProxyBytes?: Uint8Array;
}

/**
 * Converts a `CompiledSand3dAssetBundle` into a shard-ready `UnpackedSand3dShardItem`
 * with collision-free `s3d-*` catalog ID, 12-domain classification, Dual-LOD proxy bytes,
 * grounded bounds, sockets, joints, sub-parts, and `CC-BY-4.0` attribution.
 */
export function compileSand3dBundleToPackItem(
  bundle: CompiledSand3dAssetBundle,
  options?: {
    customTitleEn?: string;
    customTitleId?: string;
    extraTags?: readonly string[];
    usdaSha256?: string;
    vaultDomain?: Sand3dVaultDomainId;
  },
): UnpackedSand3dShardItem {
  const shardAssetId = sanitizeSand3dShardAssetId(
    bundle.hit.dataset,
    bundle.hit.entryId,
    options?.customTitleEn ?? bundle.hit.title,
  );
  const vaultDomain =
    options?.vaultDomain ??
    classifySand3dVaultDomain({
      dataset: bundle.hit.dataset,
      title: options?.customTitleEn ?? bundle.hit.title,
      family: bundle.hit.family,
      nJoints: bundle.conversion.joints.length,
    });
  const bankRec = compileSand3dBundleToBankRecord(bundle, {
    customId: shardAssetId,
    customTitleEn: options?.customTitleEn,
    customTitleId: options?.customTitleId,
    extraTags: [...(options?.extraTags ?? []), vaultDomain],
  });

  const inferredCat = bankRec.entry.catalogEntry.category;
  const resolvedCategory =
    inferredCat === "artifact" && vaultDomain !== "04-kitchen-everyday" && vaultDomain !== "10-music-art-relics" && vaultDomain !== "11-characters-creatures"
      ? mapSand3dDomainToCatalogCategory(vaultDomain)
      : inferredCat;

  const catalogEntry = {
    ...bankRec.entry.catalogEntry,
    id: shardAssetId,
    category: resolvedCategory,
    vaultDomain,
    ...(bundle.conversion.parts.length > 0 ? { parts: bundle.conversion.parts.slice(0, 64) } : {}),
    titleId:
      options?.customTitleId?.trim() ||
      bankRec.entry.catalogEntry.titleEn,
    sourceOrigin: "sand3d_shard" as const,
  };

  return {
    catalogEntry,
    dataset: bundle.hit.dataset,
    entryId: bundle.hit.entryId,
    family: bundle.hit.family || bundle.hit.title || "prop",
    usdaPath: bundle.hit.usdaPath,
    usdaBytes: bundle.hit.usdaBytes,
    ...(options?.usdaSha256 ? { usdaSha256: options.usdaSha256 } : {}),
    vaultDomain,
    triangleCount: bundle.conversion.triangleCount,
    ...(bundle.conversion.proxyTriangleCount
      ? { proxyTriangleCount: bundle.conversion.proxyTriangleCount }
      : {}),
    nJoints: bundle.conversion.joints.length,
    glbBytes: bundle.conversion.glbBytes,
    ...(bundle.conversion.glbProxyBytes ? { glbProxyBytes: bundle.conversion.glbProxyBytes } : {}),
  };
}

export function encodeSand3dPackBuffer(options: {
  shardIndex: number;
  shardId?: string;
  vaultDomain?: Sand3dVaultDomainId;
  codec?: Sand3dPackCompressionCodec;
  createdAtIso?: string;
  items: readonly UnpackedSand3dShardItem[];
}): {
  buffer: Buffer;
  toc: Sand3dPackTocV1;
} {
  const codec: Sand3dPackCompressionCodec = options.codec ?? 1;
  const shardId = options.shardId ?? `shard-${String(options.shardIndex).padStart(3, "0")}`;
  const compressedPayloads: Buffer[] = [];
  const entries: Sand3dPackEntryMeta[] = [];

  let payloadCursor = 0;
  let totalRawGlbBytes = 0;

  for (const item of options.items) {
    const trimmed = trimGlbFloat32Mantissas(item.glbBytes);
    const shuffled = byteShuffle4(trimmed);
    const comp = compressBlock(shuffled, codec);

    const cinemaOffset = payloadCursor;
    compressedPayloads.push(comp);
    payloadCursor += comp.byteLength;
    totalRawGlbBytes += trimmed.byteLength;

    let proxyMeta:
      | { proxyOffset: number; proxyCompLength: number; proxyRawGlbLength: number }
      | undefined;
    if (item.glbProxyBytes && item.glbProxyBytes.byteLength >= 28) {
      const proxyTrimmed = trimGlbFloat32Mantissas(item.glbProxyBytes);
      const proxyComp = compressBlock(byteShuffle4(proxyTrimmed), codec);
      proxyMeta = {
        proxyOffset: payloadCursor,
        proxyCompLength: proxyComp.byteLength,
        proxyRawGlbLength: proxyTrimmed.byteLength,
      };
      compressedPayloads.push(proxyComp);
      payloadCursor += proxyComp.byteLength;
    }

    entries.push({
      catalogEntry: item.catalogEntry,
      dataset: item.dataset,
      entryId: item.entryId,
      family: item.family,
      usdaPath: item.usdaPath,
      usdaBytes: item.usdaBytes,
      ...(item.usdaSha256 ? { usdaSha256: item.usdaSha256 } : {}),
      ...(item.vaultDomain ?? options.vaultDomain
        ? { vaultDomain: item.vaultDomain ?? options.vaultDomain }
        : {}),
      triangleCount: item.triangleCount,
      ...(item.proxyTriangleCount ? { proxyTriangleCount: item.proxyTriangleCount } : {}),
      nJoints: item.nJoints,
      offset: cinemaOffset,
      compLength: comp.byteLength,
      rawGlbLength: trimmed.byteLength,
      ...proxyMeta,
    });
  }

  const toc: Sand3dPackTocV1 = {
    schemaVersion: 1,
    shardIndex: options.shardIndex,
    shardId,
    ...(options.vaultDomain ? { vaultDomain: options.vaultDomain } : {}),
    createdAtIso: options.createdAtIso ?? new Date().toISOString(),
    totalRawGlbBytes,
    totalCompGlbBytes: payloadCursor,
    entries,
  };

  const tocRawBuf = Buffer.from(JSON.stringify(toc), "utf8");
  const tocCompBuf = compressBlock(tocRawBuf, codec);

  const header = Buffer.alloc(SAND3D_PACK_HEADER_BYTES);
  header.writeUInt32LE(SAND3D_PACK_MAGIC, 0);
  header.writeUInt8(1, 4); // version = 1
  header.writeUInt8(codec, 5);
  header.writeUInt16LE(0, 6); // reserved flags
  header.writeUInt32LE(entries.length, 8);
  header.writeUInt32LE(tocCompBuf.byteLength, 12);
  header.writeUInt32LE(tocRawBuf.byteLength, 16);

  return {
    buffer: Buffer.concat([header, tocCompBuf, ...compressedPayloads]),
    toc,
  };
}

export function writeSand3dPackFileAtomicSync(outFilePath: string, packBuffer: Buffer): void {
  mkdirSync(path.dirname(outFilePath), { recursive: true });
  const tmpPath = `${outFilePath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, packBuffer);
  renameSync(tmpPath, outFilePath);
}

export interface LoadedSand3dPackHeader {
  filePath: string;
  fileSizeBytes: number;
  mtimeMs: number;
  codec: Sand3dPackCompressionCodec;
  payloadStart: number;
  toc: Sand3dPackTocV1;
}

/**
 * Reads ONLY the 20-byte header + compressed TOC (~25-40 KB) from a `.s3dpack` shard file,
 * never loading the multi-megabyte geometry payload into memory.
 */
export function readSand3dPackTocFromFileSync(filePath: string): LoadedSand3dPackHeader {
  const st = statSync(filePath);
  if (st.size < SAND3D_PACK_HEADER_BYTES) {
    throw new Error(`Invalid .s3dpack file (too small): ${filePath}`);
  }

  const fd = openSync(filePath, "r");
  try {
    const header = Buffer.allocUnsafe(SAND3D_PACK_HEADER_BYTES);
    const readHeader = readSync(fd, header, 0, SAND3D_PACK_HEADER_BYTES, 0);
    if (readHeader !== SAND3D_PACK_HEADER_BYTES) {
      throw new Error(`Failed reading .s3dpack header: ${filePath}`);
    }
    const magic = header.readUInt32LE(0);
    const version = header.readUInt8(4);
    const codecRaw = header.readUInt8(5);
    const tocCompLen = header.readUInt32LE(12);

    if (magic !== SAND3D_PACK_MAGIC || version !== 1 || (codecRaw !== 1 && codecRaw !== 2)) {
      throw new Error(`Unsupported .s3dpack header magic/version in ${filePath}`);
    }
    if (tocCompLen === 0 || SAND3D_PACK_HEADER_BYTES + tocCompLen > st.size) {
      throw new Error(`Corrupt .s3dpack TOC bounds in ${filePath}`);
    }

    const tocCompBuf = Buffer.allocUnsafe(tocCompLen);
    const readToc = readSync(fd, tocCompBuf, 0, tocCompLen, SAND3D_PACK_HEADER_BYTES);
    if (readToc !== tocCompLen) {
      throw new Error(`Short read on .s3dpack TOC in ${filePath}`);
    }

    const codec = codecRaw as Sand3dPackCompressionCodec;
    const tocJson = decompressBlock(tocCompBuf, codec).toString("utf8");
    const toc = JSON.parse(tocJson) as Sand3dPackTocV1;

    return {
      filePath,
      fileSizeBytes: st.size,
      mtimeMs: st.mtimeMs,
      codec,
      payloadStart: SAND3D_PACK_HEADER_BYTES + tocCompLen,
      toc,
    };
  } finally {
    closeSync(fd);
  }
}

/**
 * Random-access O(1) slice extraction of a single `.glb` binary out of a 1,000-asset `.s3dpack` shard.
 */
export function extractSand3dPackGlbFromFileSync(
  filePath: string,
  payloadStart: number,
  codec: Sand3dPackCompressionCodec,
  entry: Pick<
    Sand3dPackEntryMeta,
    | "offset"
    | "compLength"
    | "rawGlbLength"
    | "proxyOffset"
    | "proxyCompLength"
    | "proxyRawGlbLength"
  >,
  options?: { preferProxy?: boolean },
): Uint8Array {
  const useProxy =
    options?.preferProxy === true &&
    typeof entry.proxyOffset === "number" &&
    typeof entry.proxyCompLength === "number" &&
    entry.proxyCompLength > 0;
  const sliceOffset = useProxy ? entry.proxyOffset! : entry.offset;
  const sliceLen = useProxy ? entry.proxyCompLength! : entry.compLength;

  const fd = openSync(filePath, "r");
  try {
    const compBuf = Buffer.allocUnsafe(sliceLen);
    const bytesRead = readSync(fd, compBuf, 0, sliceLen, payloadStart + sliceOffset);
    if (bytesRead !== sliceLen) {
      throw new Error(
        `Short payload read in ${filePath} at offset ${payloadStart + sliceOffset}`,
      );
    }
    const shuffled = decompressBlock(compBuf, codec);
    const glb = byteUnshuffle4(shuffled);
    if (glb.byteLength < 28) {
      throw new Error(`Extracted GLB too small (${glb.byteLength} bytes) in ${filePath}`);
    }
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) {
      throw new Error(`Extracted payload in ${filePath} does not start with glTF magic`);
    }
    return glb;
  } finally {
    closeSync(fd);
  }
}
