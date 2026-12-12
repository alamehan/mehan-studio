import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  kvDelete,
  kvGet,
  kvSet,
  migrateFromLocalStorage,
  resetProjectStoreForTests,
} from "../src/storage/projectStore.js";

class MemoryLocalStorage {
  private readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

describe("projectStore (memory backend when IndexedDB is unavailable)", () => {
  beforeEach(() => {
    resetProjectStoreForTests();
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryLocalStorage();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("round-trips values and returns private copies", async () => {
    await kvSet("ws", { episodes: { a: { n: 1 } } });
    const first = await kvGet<{ episodes: Record<string, { n: number }> }>("ws");
    first!.episodes.a!.n = 99;
    const second = await kvGet<{ episodes: Record<string, { n: number }> }>("ws");
    expect(second!.episodes.a!.n).toBe(1);
    await kvDelete("ws");
    expect(await kvGet("ws")).toBeUndefined();
  });

  it("migrates legacy localStorage keys and removes them only after a successful write", async () => {
    const ls = (globalThis as unknown as { localStorage: MemoryLocalStorage }).localStorage;
    ls.setItem("ws-v5", JSON.stringify({ episodes: { mine: 1 } }));
    ls.setItem("ws-v4", JSON.stringify({ episodes: { old: 1 } }));
    const merged = await migrateFromLocalStorage("ws-v5", ["ws-v5", "ws-v4", "ws-v3"], (values) => {
      expect(values.map((v) => v.key)).toEqual(["ws-v5", "ws-v4"]);
      return { episodes: Object.assign({}, ...values.map((v) => (v.value as { episodes: object }).episodes)) };
    });
    expect(merged).toEqual({ episodes: { mine: 1, old: 1 } });
    expect(await kvGet("ws-v5")).toEqual({ episodes: { mine: 1, old: 1 } });
    expect(ls.getItem("ws-v5")).toBeNull();
    expect(ls.getItem("ws-v4")).toBeNull();
  });

  it("returns undefined when there is nothing to migrate", async () => {
    expect(await migrateFromLocalStorage("none", ["none"], () => ({}))).toBeUndefined();
  });

  it("serialises writes so the last write wins", async () => {
    await Promise.all([kvSet("k", 1), kvSet("k", 2), kvSet("k", 3)]);
    expect(await kvGet("k")).toBe(3);
  });
});
