/**
 * Durable storage for a Final render's encoded video, one GOP (key frame + the frames that depend
 * on it) at a time, so an interrupted render resumes at the first GOP it has not finished.
 *
 * - `IndexedDbRenderPacketStore`: in the browser (works on every evergreen browser, desktop and
 *   mobile; survives reloads and crashes).
 * - `MemoryRenderPacketStore`: no persistence (tests, or when storage is unavailable).
 * - The CLI implements the same interface over its local render server, writing to disk.
 */

export interface StoredDecoderConfig {
  codec: string;
  codedWidth?: number;
  codedHeight?: number;
  /** Base64 of the codec description (avcC / hvcC / ...), when the codec has one. */
  descriptionB64?: string;
  colorSpace?: VideoColorSpaceInit;
}

export interface RenderMeta {
  /** Identity of the render: scene, timing, size, fps, quality and codec. A different key starts over. */
  renderKey: string;
  codec: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  gopFrames: number;
  decoderConfig?: StoredDecoderConfig;
}

export interface StoredPacket {
  type: "key" | "delta";
  timestamp: number;
  duration: number;
  data: Uint8Array;
}

export interface RenderPacketStore {
  loadMeta(renderKey: string): Promise<RenderMeta | null>;
  saveMeta(meta: RenderMeta): Promise<void>;
  /** Indices of the GOPs stored for this render. */
  listGops(renderKey: string): Promise<number[]>;
  putGop(renderKey: string, gopIndex: number, packets: readonly StoredPacket[]): Promise<void>;
  getGop(renderKey: string, gopIndex: number): Promise<StoredPacket[]>;
  /** Removes everything stored for this render (after a successful export, or to start over). */
  clear(renderKey: string): Promise<void>;
}

/** Packs packets into one binary blob: [count u32] then per packet [type u8][ts f64][dur f64][len u32][bytes]. */
export function encodePacketBlob(packets: readonly StoredPacket[]): Uint8Array {
  let size = 4;
  for (const p of packets) size += 1 + 8 + 8 + 4 + p.data.byteLength;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, packets.length, true);
  let o = 4;
  for (const p of packets) {
    view.setUint8(o, p.type === "key" ? 1 : 0);
    view.setFloat64(o + 1, p.timestamp, true);
    view.setFloat64(o + 9, p.duration, true);
    view.setUint32(o + 17, p.data.byteLength, true);
    out.set(p.data, o + 21);
    o += 21 + p.data.byteLength;
  }
  return out;
}

export function decodePacketBlob(bytes: Uint8Array): StoredPacket[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(0, true);
  const packets: StoredPacket[] = [];
  let o = 4;
  for (let i = 0; i < count; i += 1) {
    const type = view.getUint8(o) === 1 ? "key" : "delta";
    const timestamp = view.getFloat64(o + 1, true);
    const duration = view.getFloat64(o + 9, true);
    const len = view.getUint32(o + 17, true);
    packets.push({ type, timestamp, duration, data: bytes.slice(o + 21, o + 21 + len) });
    o += 21 + len;
  }
  return packets;
}

export class MemoryRenderPacketStore implements RenderPacketStore {
  private readonly metas = new Map<string, RenderMeta>();
  private readonly gops = new Map<string, Map<number, Uint8Array>>();

  async loadMeta(renderKey: string): Promise<RenderMeta | null> {
    return this.metas.get(renderKey) ?? null;
  }
  async saveMeta(meta: RenderMeta): Promise<void> {
    this.metas.set(meta.renderKey, meta);
  }
  async listGops(renderKey: string): Promise<number[]> {
    return [...(this.gops.get(renderKey)?.keys() ?? [])].sort((a, b) => a - b);
  }
  async putGop(renderKey: string, gopIndex: number, packets: readonly StoredPacket[]): Promise<void> {
    if (!this.gops.has(renderKey)) this.gops.set(renderKey, new Map());
    this.gops.get(renderKey)!.set(gopIndex, encodePacketBlob(packets));
  }
  async getGop(renderKey: string, gopIndex: number): Promise<StoredPacket[]> {
    const blob = this.gops.get(renderKey)?.get(gopIndex);
    if (!blob) throw new Error(`GOP ${gopIndex} of render ${renderKey} is missing.`);
    return decodePacketBlob(blob);
  }
  async clear(renderKey: string): Promise<void> {
    this.metas.delete(renderKey);
    this.gops.delete(renderKey);
  }
}

const DB_NAME = "mehan-studio-final-render";
const META = "meta";
const GOPS = "gops";

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  });
}

export class IndexedDbRenderPacketStore implements RenderPacketStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  static isAvailable(): boolean {
    return typeof indexedDB !== "undefined";
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, 1);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "renderKey" });
          if (!db.objectStoreNames.contains(GOPS)) db.createObjectStore(GOPS);
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error ?? new Error("Cannot open render storage."));
      });
    }
    return this.dbPromise;
  }

  private async store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.db()).transaction(name, mode).objectStore(name);
  }

  async loadMeta(renderKey: string): Promise<RenderMeta | null> {
    return ((await idbRequest((await this.store(META, "readonly")).get(renderKey))) as RenderMeta | undefined) ?? null;
  }
  async saveMeta(meta: RenderMeta): Promise<void> {
    await idbRequest((await this.store(META, "readwrite")).put(meta));
  }
  async listGops(renderKey: string): Promise<number[]> {
    const range = IDBKeyRange.bound([renderKey, 0], [renderKey, Number.MAX_SAFE_INTEGER]);
    const keys = (await idbRequest((await this.store(GOPS, "readonly")).getAllKeys(range))) as [string, number][];
    return keys.map((k) => k[1]).sort((a, b) => a - b);
  }
  async putGop(renderKey: string, gopIndex: number, packets: readonly StoredPacket[]): Promise<void> {
    const blob = new Blob([encodePacketBlob(packets) as BlobPart]);
    await idbRequest((await this.store(GOPS, "readwrite")).put(blob, [renderKey, gopIndex]));
  }
  async getGop(renderKey: string, gopIndex: number): Promise<StoredPacket[]> {
    const blob = (await idbRequest((await this.store(GOPS, "readonly")).get([renderKey, gopIndex]))) as Blob | undefined;
    if (!blob) throw new Error(`GOP ${gopIndex} of render ${renderKey} is missing.`);
    return decodePacketBlob(new Uint8Array(await blob.arrayBuffer()));
  }
  async clear(renderKey: string): Promise<void> {
    const range = IDBKeyRange.bound([renderKey, 0], [renderKey, Number.MAX_SAFE_INTEGER]);
    await idbRequest((await this.store(GOPS, "readwrite")).delete(range));
    await idbRequest((await this.store(META, "readwrite")).delete(renderKey));
  }
}
