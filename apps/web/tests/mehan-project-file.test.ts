import { describe, expect, it } from "vitest";
import {
  collectReferencedAssetIds,
  decodeMehanProject,
  encodeMehanProject,
  MEHAN_PROJECT_FORMAT,
  MEHAN_PROJECT_VERSION,
  MehanProjectFileError,
  type MehanProjectFileV1,
  uniqueSlug,
} from "../src/storage/mehanProjectFile.js";

const sample: MehanProjectFileV1 = {
  format: MEHAN_PROJECT_FORMAT,
  version: MEHAN_PROJECT_VERSION,
  exportedAt: "2026-12-10T00:00:00.000Z",
  episode: {
    slug: "kitchen-day",
    history: [{ title: "v1" }, { title: "v2", props: [{ source: { type: "catalog", assetId: "bank-kettle" } }] }],
    cursor: 2,
  },
  assets: [{ id: "bank-kettle", entry: {}, glbBase64: "AAAA" }],
  motionLibraries: [],
};

describe(".mehan project file", () => {
  it("round-trips through gzip and is smaller than the JSON for repetitive content", async () => {
    const big = { ...sample, episode: { ...sample.episode, history: Array.from({ length: 20 }, () => sample.episode.history[1]) , cursor: 20 } };
    const bytes = await encodeMehanProject(big);
    expect(bytes[0]).toBe(0x1f);
    expect(bytes[1]).toBe(0x8b);
    expect(bytes.byteLength).toBeLessThan(JSON.stringify(big).length);
    expect(await decodeMehanProject(bytes)).toEqual(big);
  });

  it("accepts plain JSON envelopes and repairs an out-of-range cursor", async () => {
    const plain = new TextEncoder().encode(JSON.stringify({ ...sample, episode: { ...sample.episode, cursor: 99 } }));
    const decoded = await decodeMehanProject(plain);
    expect(decoded.episode.cursor).toBe(2);
  });

  it("rejects foreign files, newer versions and empty films with clear errors", async () => {
    const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
    await expect(decodeMehanProject(enc({ hello: 1 }))).rejects.toBeInstanceOf(MehanProjectFileError);
    await expect(decodeMehanProject(enc({ ...sample, version: 99 }))).rejects.toThrow(/newer/);
    await expect(decodeMehanProject(enc({ ...sample, episode: { slug: "x", history: [], cursor: 1 } }))).rejects.toThrow(
      /no film/,
    );
    await expect(decodeMehanProject(new Uint8Array([0x1f, 0x8b, 1, 2, 3]))).rejects.toThrow(/damaged/);
  });

  it("bundles only the custom assets the current scene references", () => {
    expect(collectReferencedAssetIds(sample.episode, ["bank-kettle", "bank-unused"])).toEqual(["bank-kettle"]);
  });

  it("never overwrites an existing film slug", () => {
    const taken = new Set(["kitchen-day", "kitchen-day-2"]);
    expect(uniqueSlug("Kitchen Day", (s) => taken.has(s))).toBe("kitchen-day-3");
    expect(uniqueSlug("", () => false)).toBe("imported-film");
  });
});
