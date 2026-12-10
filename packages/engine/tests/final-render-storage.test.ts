import { describe, expect, it } from "vitest";
import { deserializeDecoderConfig, serializeDecoderConfig } from "../src/export/FinalRenderSession.js";
import {
  decodePacketBlob,
  encodePacketBlob,
  MemoryRenderPacketStore,
  type StoredPacket,
} from "../src/export/RenderPacketStore.js";
import { crc32, encodeWav16, StoreZipWriter } from "../src/export/StoreZipWriter.js";

const bytes = (...v: number[]) => new Uint8Array(v);

/** Reads a STORE zip back through its central directory (the way unzip tools do). */
function readZip(zip: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.byteLength - 22;
  expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const count = v.getUint16(eocd + 10, true);
  let o = v.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i += 1) {
    expect(v.getUint32(o, true)).toBe(0x02014b50);
    const crc = v.getUint32(o + 16, true);
    const size = v.getUint32(o + 20, true);
    const nameLen = v.getUint16(o + 28, true);
    const extraLen = v.getUint16(o + 30, true);
    const local = v.getUint32(o + 42, true);
    const name = new TextDecoder().decode(zip.subarray(o + 46, o + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const dataStart = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = zip.slice(dataStart, dataStart + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    o += 46 + nameLen + extraLen;
  }
  return out;
}

describe("Final render storage", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes a ZIP that reads back file for file", async () => {
    const parts: Uint8Array[] = [];
    const zip = new StoreZipWriter((b) => {
      parts.push(b.slice());
    });
    const a = new Uint8Array(1000).map((_, i) => i % 251);
    await zip.addFile("frames/frame-000000.png", a);
    await zip.addFile("audio.wav", bytes(1, 2, 3));
    await zip.finish();
    const all = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
    let o = 0;
    for (const p of parts) {
      all.set(p, o);
      o += p.byteLength;
    }
    const files = readZip(all);
    expect([...files.keys()]).toEqual(["frames/frame-000000.png", "audio.wav"]);
    expect(files.get("frames/frame-000000.png")).toEqual(a);
    expect(files.get("audio.wav")).toEqual(bytes(1, 2, 3));
  });

  it("encodes 16-bit stereo WAV", () => {
    const wav = encodeWav16(new Float32Array([0, 1, -1]), new Float32Array([0.5, -0.5, 2]), 48000);
    const v = new DataView(wav.buffer);
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(40, true)).toBe(12);
    expect(v.getInt16(44 + 4, true)).toBe(32767);
    expect(v.getInt16(46 + 8, true)).toBe(32767); // clamped
  });

  it("round-trips encoded packets and the decoder config", async () => {
    const packets: StoredPacket[] = [
      { type: "key", timestamp: 4, duration: 1 / 60, data: bytes(9, 8, 7) },
      { type: "delta", timestamp: 4 + 1 / 60, duration: 1 / 60, data: bytes() },
    ];
    expect(decodePacketBlob(encodePacketBlob(packets))).toEqual(packets);

    const store = new MemoryRenderPacketStore();
    await store.putGop("k", 2, packets);
    await store.putGop("k", 0, packets);
    expect(await store.listGops("k")).toEqual([0, 2]);
    expect(await store.getGop("k", 2)).toEqual(packets);
    await store.clear("k");
    expect(await store.listGops("k")).toEqual([]);

    const cfg = serializeDecoderConfig({ codec: "avc1.640028", codedWidth: 1920, codedHeight: 1080, description: bytes(1, 100, 0, 40) });
    expect(JSON.parse(JSON.stringify(cfg))).toEqual(cfg);
    const back = deserializeDecoderConfig(cfg);
    expect(back.codec).toBe("avc1.640028");
    expect(new Uint8Array(back.description as ArrayBuffer)).toEqual(bytes(1, 100, 0, 40));
  });
});
