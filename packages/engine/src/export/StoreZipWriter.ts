/**
 * Minimal streaming ZIP writer (STORE method: PNG and WAV are already compressed or not worth
 * compressing). Used for the image-sequence fallback when the device has no video encoder.
 * Entries are written sequentially with sizes and CRC in the local header, so the output is a
 * plain append-only byte stream. Supports ZIP64 for archives over 4 GiB.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface CentralEntry {
  name: Uint8Array;
  crc: number;
  size: number;
  offset: number;
}

const U32_MAX = 0xffffffff;

export class StoreZipWriter {
  private offset = 0;
  private readonly entries: CentralEntry[] = [];
  private readonly encoder = new TextEncoder();

  /** `sink` receives the archive bytes in order. */
  constructor(private readonly sink: (bytes: Uint8Array) => Promise<void> | void) {}

  async addFile(name: string, data: Uint8Array): Promise<void> {
    const nameBytes = this.encoder.encode(name);
    const crc = crc32(data);
    const zip64 = data.byteLength >= U32_MAX || this.offset >= U32_MAX;
    const extra = zip64 ? 20 : 0;
    const header = new Uint8Array(30 + nameBytes.length + extra);
    const v = new DataView(header.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, zip64 ? 45 : 20, true);
    v.setUint16(6, 0x0800, true); // UTF-8 names
    v.setUint16(8, 0, true); // STORE
    v.setUint32(10, 0, true); // time/date: fixed, keeps output deterministic
    v.setUint32(14, crc, true);
    v.setUint32(18, zip64 ? U32_MAX : data.byteLength, true);
    v.setUint32(22, zip64 ? U32_MAX : data.byteLength, true);
    v.setUint16(26, nameBytes.length, true);
    v.setUint16(28, extra, true);
    header.set(nameBytes, 30);
    if (zip64) {
      const o = 30 + nameBytes.length;
      v.setUint16(o, 0x0001, true);
      v.setUint16(o + 2, 16, true);
      v.setBigUint64(o + 4, BigInt(data.byteLength), true);
      v.setBigUint64(o + 12, BigInt(data.byteLength), true);
    }
    this.entries.push({ name: nameBytes, crc, size: data.byteLength, offset: this.offset });
    await this.sink(header);
    await this.sink(data);
    this.offset += header.byteLength + data.byteLength;
  }

  async finish(): Promise<void> {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const zip64 = e.size >= U32_MAX || e.offset >= U32_MAX;
      const extra = zip64 ? 28 : 0;
      const rec = new Uint8Array(46 + e.name.length + extra);
      const v = new DataView(rec.buffer);
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 45, true);
      v.setUint16(6, zip64 ? 45 : 20, true);
      v.setUint16(8, 0x0800, true);
      v.setUint16(10, 0, true);
      v.setUint32(12, 0, true);
      v.setUint32(16, e.crc, true);
      v.setUint32(20, zip64 ? U32_MAX : e.size, true);
      v.setUint32(24, zip64 ? U32_MAX : e.size, true);
      v.setUint16(28, e.name.length, true);
      v.setUint16(30, extra, true);
      v.setUint32(42, zip64 ? U32_MAX : e.offset, true);
      rec.set(e.name, 46);
      if (zip64) {
        const o = 46 + e.name.length;
        v.setUint16(o, 0x0001, true);
        v.setUint16(o + 2, 24, true);
        v.setBigUint64(o + 4, BigInt(e.size), true);
        v.setBigUint64(o + 12, BigInt(e.size), true);
        v.setBigUint64(o + 20, BigInt(e.offset), true);
      }
      await this.sink(rec);
      this.offset += rec.byteLength;
    }
    const cdSize = this.offset - cdStart;
    const needZip64 = cdStart >= U32_MAX || this.entries.length >= 0xffff;
    if (needZip64) {
      const z = new Uint8Array(56 + 20);
      const v = new DataView(z.buffer);
      v.setUint32(0, 0x06064b50, true);
      v.setBigUint64(4, 44n, true);
      v.setUint16(12, 45, true);
      v.setUint16(14, 45, true);
      v.setBigUint64(24, BigInt(this.entries.length), true);
      v.setBigUint64(32, BigInt(this.entries.length), true);
      v.setBigUint64(40, BigInt(cdSize), true);
      v.setBigUint64(48, BigInt(cdStart), true);
      v.setUint32(56, 0x07064b50, true);
      v.setBigUint64(64, BigInt(this.offset), true);
      v.setUint32(72, 1, true);
      await this.sink(z);
    }
    const end = new Uint8Array(22);
    const v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, Math.min(0xffff, this.entries.length), true);
    v.setUint16(10, Math.min(0xffff, this.entries.length), true);
    v.setUint32(12, Math.min(U32_MAX, cdSize), true);
    v.setUint32(16, needZip64 ? U32_MAX : cdStart, true);
    await this.sink(end);
  }
}

/** 16-bit PCM stereo WAV bytes. */
export function encodeWav16(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const n = Math.min(left.length, right.length);
  const out = new Uint8Array(44 + n * 4);
  const v = new DataView(out.buffer);
  const ascii = (o: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) out[o + i] = s.charCodeAt(i);
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + n * 4, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i += 1) {
    v.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, left[i]!)) * 32767), true);
    v.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, right[i]!)) * 32767), true);
  }
  return out;
}
