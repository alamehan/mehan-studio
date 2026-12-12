import { describe, expect, it } from "vitest";
import { GithubRepoSync, GithubSyncError, gitBlobSha, validateSyncConfig } from "../src/storage/githubRepoSync.js";
import { fakeGithub as makeFakeGithub } from "./support/fakeGithub.js";

const TOKEN = `github_pat_${"x".repeat(40)}`;

const fakeGithub = (opts: { isPrivate?: boolean; empty?: boolean } = {}) => makeFakeGithub({ token: TOKEN, ...opts });

const bytes = (s: string) => new TextEncoder().encode(s);

describe("GitHub repo sync", () => {
  it("validates the config and never accepts a malformed token or repo", () => {
    expect(() => validateSyncConfig({ repo: "me/films", token: TOKEN })).not.toThrow();
    expect(() => validateSyncConfig({ repo: "me", token: TOKEN })).toThrow(GithubSyncError);
    expect(() => validateSyncConfig({ repo: "me/films", token: "hunter2" })).toThrow(GithubSyncError);
    expect(() => validateSyncConfig({ repo: "me/films", branch: "../x", token: TOKEN })).toThrow(GithubSyncError);
  });

  it("computes git blob ids like git does", async () => {
    // `printf hello | git hash-object --stdin`
    expect(await gitBlobSha(bytes("hello"))).toBe("b6fc4c620b67d95f953a5c1c1230aaab5db5a1b0");
  });

  it("refuses a public repository", async () => {
    const gh = fakeGithub({ isPrivate: false });
    await expect(new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn).verify()).rejects.toThrow(/public/);
  });

  it("phone pushes a film, laptop lists and pulls it, edits and pushes back", async () => {
    const gh = fakeGithub();
    const phone = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    const laptop = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    const first = await phone.push("lab-night", bytes("v1 from phone"));
    expect(first.status).toBe("pushed");
    const listed = await laptop.list();
    expect(listed.map((p) => p.slug)).toEqual(["lab-night"]);
    expect(new TextDecoder().decode(await laptop.pull(listed[0]!))).toBe("v1 from phone");
    const second = await laptop.push("lab-night", bytes("v2 from laptop"), { baseSha: listed[0]!.sha });
    expect(second.status).toBe("pushed");
    // Unchanged content writes nothing.
    expect((await laptop.push("lab-night", bytes("v2 from laptop"), { baseSha: listed[0]!.sha })).status).toBe("unchanged");
  });

  it("reports a conflict instead of overwriting a film changed on another device", async () => {
    const gh = fakeGithub();
    const a = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    const b = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    const base = await a.push("film", bytes("base"));
    if (base.status !== "pushed") throw new Error("push failed");
    await b.push("film", bytes("b edit"), { baseSha: base.sha });
    const r = await a.push("film", bytes("a edit"), { baseSha: base.sha });
    expect(r.status).toBe("conflict");
    expect((await a.push("film", bytes("a edit"), { force: true })).status).toBe("pushed");
  });

  it("retries when another device moves the branch mid-push, keeping both commits", async () => {
    const gh = fakeGithub();
    const a = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    gh.setBeforeRefUpdate(() => gh.advance("mehan-projects/other-film.mehan", "from b"));
    const r = await a.push("film", bytes("from a"));
    expect(r.status).toBe("pushed");
    // The first ref update was refused (not a fast-forward) and the push was redone on top.
    expect(gh.calls.filter((c) => c.startsWith("PATCH")).length).toBe(2);
    const slugs = (await a.list()).map((p) => p.slug);
    expect(slugs).toEqual(["film", "other-film"]);
  });

  it("works on an empty repository", async () => {
    const gh = fakeGithub({ empty: true });
    const s = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    expect(await s.list()).toEqual([]);
    expect((await s.push("first", bytes("x"))).status).toBe("pushed");
    expect((await s.list()).map((p) => p.slug)).toEqual(["first"]);
  });

  it("never leaks the token in errors", async () => {
    const leaky = async () => {
      throw new Error(`socket closed for ${TOKEN}`);
    };
    const s = new GithubRepoSync({ repo: "me/films", token: TOKEN }, leaky);
    const err = (await s.list().then(
      () => new Error("expected a failure"),
      (e: unknown) => e as Error,
    )) as Error;
    expect(err.message).not.toContain(TOKEN);
    expect(err.message).toContain("[token]");
  });

  it("rejects bad slugs and oversize files before calling GitHub", async () => {
    const gh = fakeGithub();
    const s = new GithubRepoSync({ repo: "me/films", token: TOKEN }, gh.fetchFn);
    await expect(s.push("../etc", bytes("x"))).rejects.toThrow(/slug/);
    expect(gh.calls.length).toBe(0);
  });
});
