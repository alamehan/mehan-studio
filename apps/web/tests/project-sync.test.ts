import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { GithubRepoSync, GithubSyncConfig, PushResult, RemoteProject } from "../src/storage/githubRepoSync.js";
import { ProjectSync, type SyncBackend } from "../src/storage/projectSync.js";

/** One shared "repo" (files by slug), standing in for GitHub. */
class FakeRepo {
  files = new Map<string, Uint8Array>();
  sha = (b: Uint8Array) => createHash("sha1").update(b).digest("hex");
  client(): GithubRepoSync {
    const repo = this;
    return {
      async verify() {
        return { private: true, defaultBranch: "main" };
      },
      async list(): Promise<RemoteProject[]> {
        return [...repo.files].map(([slug, b]) => ({ slug, path: `mehan-projects/${slug}.mehan`, sha: repo.sha(b), size: b.byteLength }));
      },
      async pull(p: { sha: string }) {
        const hit = [...repo.files.values()].find((b) => repo.sha(b) === p.sha);
        if (!hit) throw new Error("gone");
        return hit;
      },
      async push(slug: string, bytes: Uint8Array, o: { baseSha?: string; force?: boolean } = {}): Promise<PushResult> {
        const cur = repo.files.get(slug);
        if (cur && !o.force && o.baseSha !== repo.sha(cur)) return { status: "conflict", remoteSha: repo.sha(cur) };
        if (cur && repo.sha(cur) === repo.sha(bytes)) return { status: "unchanged", sha: repo.sha(bytes) };
        repo.files.set(slug, bytes);
        return { status: "pushed", sha: repo.sha(bytes), commit: "c" };
      },
    } as unknown as GithubRepoSync;
  }
}

/** One device: its own films (slug -> content text) and its own key-value storage. */
function device(repo: FakeRepo) {
  const films = new Map<string, string>();
  const kv = new Map<string, unknown>();
  const enc = (s: string) => new TextEncoder().encode(s);
  const backend: SyncBackend = {
    kvGet: async <T,>(k: string) => kv.get(k) as T | undefined,
    kvSet: async (k, v) => void kv.set(k, structuredClone(v)),
    kvDelete: async (k) => void kv.delete(k),
    exportFilm: async (slug) => enc(JSON.stringify({ slug, body: films.get(slug) })),
    importFilm: async (bytes, replaceSlug) => {
      const doc = JSON.parse(new TextDecoder().decode(bytes)) as { slug: string; body: string };
      let slug = replaceSlug ?? doc.slug;
      if (!replaceSlug) for (let i = 2; films.has(slug); i += 1) slug = `${doc.slug}-${i}`;
      films.set(slug, doc.body);
      return { slug };
    },
    fingerprint: async (slug) => (films.has(slug) ? createHash("sha256").update(films.get(slug)!).digest("hex") : null),
  };
  const sync = new ProjectSync(backend, () => repo.client());
  return { films, kv, sync };
}

const CONFIG: GithubSyncConfig = { repo: "owner/films", branch: "main", token: "github_pat_dummy" };

describe("Project sync between devices", () => {
  it("phone starts a film, laptop pulls it, edits, pushes; phone updates in place", async () => {
    const repo = new FakeRepo();
    const phone = device(repo);
    const laptop = device(repo);
    await phone.sync.connect(CONFIG);
    await laptop.sync.connect(CONFIG);

    phone.films.set("sunrise", "v1");
    expect(await phone.sync.push("sunrise")).toEqual({ status: "pushed" });

    const [remote] = await laptop.sync.listRemote();
    expect(remote).toMatchObject({ slug: "sunrise", remoteChanged: true });
    expect(await laptop.sync.pull(remote!)).toEqual({ status: "imported", slug: "sunrise" });
    laptop.films.set("sunrise", "v2-laptop");
    expect(await laptop.sync.push("sunrise")).toEqual({ status: "pushed" });

    const [again] = await phone.sync.listRemote();
    expect(again).toMatchObject({ localSlug: "sunrise", remoteChanged: true });
    expect(await phone.sync.pull(again!)).toEqual({ status: "updated", slug: "sunrise" });
    expect(phone.films.get("sunrise")).toBe("v2-laptop");
    expect(phone.films.size).toBe(1);
    expect(await phone.sync.pull((await phone.sync.listRemote())[0]!)).toEqual({ status: "up-to-date", slug: "sunrise" });
  });

  it("never overwrites silently when both devices edited", async () => {
    const repo = new FakeRepo();
    const phone = device(repo);
    const laptop = device(repo);
    await phone.sync.connect(CONFIG);
    await laptop.sync.connect(CONFIG);
    phone.films.set("storm", "base");
    await phone.sync.push("storm");
    await laptop.sync.pull((await laptop.sync.listRemote())[0]!);

    laptop.films.set("storm", "laptop-edit");
    await laptop.sync.push("storm");
    phone.films.set("storm", "phone-edit");

    // Push from the phone is refused (the repo copy moved on) …
    expect(await phone.sync.push("storm")).toEqual({ status: "conflict" });
    // … and so is a plain pull (the phone has unsynced edits).
    const remote = (await phone.sync.listRemote())[0]!;
    expect(await phone.sync.pull(remote)).toEqual({ status: "conflict", slug: "storm" });
    expect(phone.films.get("storm")).toBe("phone-edit");

    // The owner's choices: keep both (theirs as a copy) …
    expect(await phone.sync.pull(remote, "copy")).toEqual({ status: "imported", slug: "storm-2" });
    expect(phone.films.get("storm")).toBe("phone-edit");
    expect(phone.films.get("storm-2")).toBe("laptop-edit");
    // … or keep mine everywhere.
    expect(await phone.sync.push("storm", { force: true })).toEqual({ status: "pushed" });
    expect(new TextDecoder().decode(repo.files.get("storm")!)).toContain("phone-edit");
  });

  it("keeps the token on the device and forgets it on disconnect", async () => {
    const repo = new FakeRepo();
    const phone = device(repo);
    await phone.sync.connect(CONFIG);
    expect((await phone.sync.settings())?.token).toBe(CONFIG.token);
    phone.films.set("a", "x");
    await phone.sync.push("a");
    // The film file sent to the repo never carries the token.
    expect(new TextDecoder().decode(repo.files.get("a")!)).not.toContain("github_pat_");
    await phone.sync.disconnect();
    expect(await phone.sync.settings()).toBeUndefined();
    expect(phone.kv.size).toBe(0);
    await expect(phone.sync.push("a")).rejects.toThrow(/Connect/);
  });
});
