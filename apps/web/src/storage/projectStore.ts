/**
 * Project Store — durable, device-local persistence for the static (GitHub Pages) Studio.
 *
 * Replaces `localStorage` (a few MB, string-only, silent quota loss) with IndexedDB:
 * structured values, hundreds of MB, and explicit errors when the device runs out of space.
 * Reads are served from an in-memory cache; writes are serialised through one queue and
 * broadcast to other open tabs so they never act on a stale copy.
 */

const DB_NAME = "mehan-studio-projects";
const DB_VERSION = 1;
const KV_STORE = "kv";
const CHANNEL_NAME = "mehan-studio-project-store";

export class StorageQuotaError extends Error {
  constructor(key: string, cause: unknown) {
    super(
      `Device storage is full: could not save "${key}". Free space (delete old films or exports) and try again.`,
    );
    this.name = "StorageQuotaError";
    (this as { cause?: unknown }).cause = cause;
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memoryFallback = new Map<string, unknown>();
const cache = new Map<string, unknown>();
let writeQueue: Promise<void> = Promise.resolve();
let channel: BroadcastChannel | null = null;

function ensureChannel(): void {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (ev: MessageEvent<{ type: string; key: string }>) => {
    if (ev.data?.type === "invalidate") cache.delete(ev.data.key);
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(KV_STORE)) req.result.createObjectStore(KV_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function cloneValue<T>(value: T): T {
  return typeof structuredClone === "function" ? structuredClone(value) : (JSON.parse(JSON.stringify(value)) as T);
}

function isQuotaError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name ?? "";
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

/** Read a value (a private copy: callers may mutate it freely before `kvSet`). */
export async function kvGet<T>(key: string): Promise<T | undefined> {
  ensureChannel();
  if (cache.has(key)) return cloneValue(cache.get(key) as T);
  const db = await openDb();
  if (!db) return memoryFallback.has(key) ? cloneValue(memoryFallback.get(key) as T) : undefined;
  const value = await new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(KV_STORE, "readonly");
    const req = tx.objectStore(KV_STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
  if (value !== undefined) cache.set(key, value);
  return value === undefined ? undefined : cloneValue(value);
}

let persistRequested = false;

/** Persist a value. Rejects with `StorageQuotaError` when the device is out of space. */
export function kvSet<T>(key: string, value: T): Promise<void> {
  ensureChannel();
  if (!persistRequested) {
    // Ask once, on the first real write, so the browser keeps films under storage pressure.
    persistRequested = true;
    void requestPersistentStorage();
  }
  const snapshot = cloneValue(value);
  const task = writeQueue.then(async () => {
    const db = await openDb();
    if (!db) {
      memoryFallback.set(key, snapshot);
      cache.set(key, snapshot);
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KV_STORE, "readwrite");
      tx.objectStore(KV_STORE).put(snapshot, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }).catch((err: unknown) => {
      throw isQuotaError(err) ? new StorageQuotaError(key, err) : err;
    });
    cache.set(key, snapshot);
    channel?.postMessage({ type: "invalidate", key });
  });
  // Keep the queue alive after a failed write; the caller still receives the rejection.
  writeQueue = task.catch(() => undefined);
  return task;
}

export async function kvDelete(key: string): Promise<void> {
  ensureChannel();
  cache.delete(key);
  memoryFallback.delete(key);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(KV_STORE, "readwrite");
    tx.objectStore(KV_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  channel?.postMessage({ type: "invalidate", key });
}

/**
 * One-time migration of a legacy `localStorage` entry into the store.
 * The legacy keys are removed only after the new copy is safely written.
 */
export async function migrateFromLocalStorage<T>(
  key: string,
  legacyKeys: readonly string[],
  merge: (legacyValues: ReadonlyArray<{ key: string; value: unknown }>) => T | undefined,
): Promise<T | undefined> {
  if (typeof localStorage === "undefined") return undefined;
  const legacyValues: Array<{ key: string; value: unknown }> = [];
  const found: string[] = [];
  for (const legacyKey of legacyKeys) {
    const raw = localStorage.getItem(legacyKey);
    if (!raw) continue;
    found.push(legacyKey);
    try {
      legacyValues.push({ key: legacyKey, value: JSON.parse(raw) });
    } catch {
      // Ignore malformed legacy entries.
    }
  }
  if (found.length === 0) return undefined;
  const merged = merge(legacyValues);
  if (merged === undefined) return undefined;
  await kvSet(key, merged);
  for (const legacyKey of found) localStorage.removeItem(legacyKey);
  return merged;
}

export interface StorageHealth {
  persisted: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  backend: "indexeddb" | "memory";
}

/** Ask the browser to keep this site's data under storage pressure (best effort). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageHealth(): Promise<StorageHealth> {
  const db = await openDb();
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted = false;
  try {
    if (typeof navigator !== "undefined" && navigator.storage) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? null;
      quotaBytes = est.quota ?? null;
      persisted = (await navigator.storage.persisted?.()) ?? false;
    }
  } catch {
    // Estimates are optional.
  }
  return { persisted, usageBytes, quotaBytes, backend: db ? "indexeddb" : "memory" };
}

/** Test hook: drop the in-memory cache and connection (does not delete stored data). */
export function resetProjectStoreForTests(): void {
  cache.clear();
  memoryFallback.clear();
  dbPromise = null;
  writeQueue = Promise.resolve();
}
