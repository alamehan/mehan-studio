import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { importMehanIntoWorkspace, normalizeTurboOrigins } from "../server/turboNode.js";
import { startStudioServer } from "../server/studioRpcPlugin.js";
import { loadTurboPairing, parseTurboBase, parseTurboFragment, TurboClient } from "../src/security/turboClient.js";

const KEY = "a".repeat(64);
const scene = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../templates/starter-workspace/episodes/alamehan-sand-locomotive/scene.json"), "utf8"),
) as Record<string, unknown>;

function mehan(slug: string, extra: Record<string, unknown> = {}): Uint8Array {
  return gzipSync(
    Buffer.from(
      JSON.stringify({
        format: "mehan-project",
        version: 1,
        exportedAt: new Date().toISOString(),
        episode: { slug, history: [scene], cursor: 1, storyBrief: { title: "t" } },
        assets: [],
        motionLibraries: [],
        ...extra,
      }),
    ),
  );
}

const tmpDirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), "turbo-"));
  tmpDirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of tmpDirs) rmSync(d, { recursive: true, force: true });
});

describe("Turbo pairing (web app side)", () => {
  it("accepts only a node on this machine with a well-formed key", () => {
    expect(parseTurboBase("http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321");
    expect(parseTurboBase("http://localhost:5000/x")).toBe("http://localhost:5000");
    expect(parseTurboBase("https://evil.example:4321")).toBeNull();
    expect(parseTurboBase("http://192.168.1.5:4321")).toBeNull();
    expect(parseTurboBase("http://127.0.0.1:80")).toBeNull();
    expect(parseTurboFragment(`#turbo=${encodeURIComponent("http://127.0.0.1:4321")}&key=${KEY}`)).toEqual({ base: "http://127.0.0.1:4321", key: KEY });
    expect(parseTurboFragment("#turbo=http%3A%2F%2F127.0.0.1%3A4321&key=short")).toBeNull();
  });

  it("adopts the pairing from the link once and removes it from the address bar", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    let replaced = "";
    const p = loadTurboPairing(
      { hash: `#turbo=${encodeURIComponent("http://127.0.0.1:4321")}&key=${KEY}`, pathname: "/mehan-studio/", search: "" },
      storage,
      (u) => {
        replaced = u;
      },
    );
    expect(p?.base).toBe("http://127.0.0.1:4321");
    expect(replaced).toBe("/mehan-studio/");
    // A reload (no fragment) keeps the tab's pairing.
    expect(loadTurboPairing({ hash: "", pathname: "/", search: "" }, storage, () => undefined)).toEqual(p);
  });
});

describe("Turbo node (PC side)", () => {
  it("refuses wildcard, plain-http and path origins", () => {
    expect(normalizeTurboOrigins(["https://owner.github.io/", "http://localhost:5173"])).toEqual(["https://owner.github.io", "http://localhost:5173"]);
    expect(() => normalizeTurboOrigins(["*"])).toThrow(/wildcard/);
    expect(() => normalizeTurboOrigins(["http://owner.github.io"])).toThrow(/https/);
    expect(() => normalizeTurboOrigins(["https://owner.github.io/mehan-studio"])).toThrow(/origin only/);
  });

  it("imports a .mehan as a new film and never overwrites one", () => {
    const ws = tmp();
    const a = importMehanIntoWorkspace(ws, mehan("my-film"));
    const b = importMehanIntoWorkspace(ws, mehan("my-film"));
    expect(a.slug).toBe("my-film");
    expect(b.slug).toBe("my-film-2");
    const written = JSON.parse(readFileSync(path.join(ws, "episodes", "my-film-2", "scene.json"), "utf8"));
    expect(written.episodeSlug).toBe("my-film-2");
    expect(existsSync(path.join(ws, "episodes", "my-film", "01-story-brief.json"))).toBe(true);
  });

  it("rejects damaged projects and unsafe slugs", () => {
    const ws = tmp();
    expect(() => importMehanIntoWorkspace(ws, new TextEncoder().encode("nope"))).toThrow(/Mehan/);
    expect(() => importMehanIntoWorkspace(ws, mehan("../escape"))).toThrow(/valid film/);
    expect(() => importMehanIntoWorkspace(ws, mehan("ok", { episode: { slug: "ok", history: [{ nope: true }], cursor: 1 } }))).toThrow(/validate/);
  });

  it("serves a paired site over CORS on Turbo routes only, with the key, and renders through the node", async () => {
    const ws = tmp();
    const site = "https://owner.github.io";
    let rendered = "";
    const running = await startStudioServer({
      workspaceDir: ws,
      port: 0,
      turbo: {
        allowedOrigins: [site],
        renderEpisode: async (dir, slug, o) => {
          rendered = slug;
          o.onProgress(5, 10);
          const out = path.join(dir, "episodes", slug, "out.mp4");
          writeFileSync(out, Buffer.from("fake-mp4"));
          return { mp4Path: out };
        },
      },
    });
    try {
      const base = running.url;
      // Preflight (with Chrome's Private Network Access request).
      const pre = await fetch(`${base}/__studio/api/turbo/status`, {
        method: "OPTIONS",
        headers: { Origin: site, "Access-Control-Request-Method": "POST", "Access-Control-Request-Private-Network": "true" },
      });
      expect(pre.status).toBe(204);
      expect(pre.headers.get("access-control-allow-origin")).toBe(site);
      expect(pre.headers.get("access-control-allow-private-network")).toBe("true");
      // Foreign origins get no CORS; a paired origin without the key is refused, even for reads.
      const foreign = await fetch(`${base}/__studio/api/turbo/status`, { headers: { Origin: "https://evil.example", "X-Studio-Token": running.pairingKey } });
      expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
      expect((await fetch(`${base}/__studio/api/turbo/status`, { headers: { Origin: site } })).status).toBe(403);
      // The paired site cannot reach the rest of the local API.
      expect((await fetch(`${base}/__studio/api/episodes`, { headers: { Origin: site, "X-Studio-Token": running.pairingKey } })).status).toBe(403);

      // Full flow through the web app's client (fetch with the site's Origin, as a browser would).
      const siteFetch = (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { ...(init?.headers as Record<string, string>), Origin: site } });
      const client = new TurboClient({ base, key: running.pairingKey }, siteFetch);
      expect((await client.status()).capabilities).toContain("render");
      const progress: number[] = [];
      const r = await client.renderProject(mehan("phone-film"), { pollMs: 20, onProgress: (j) => progress.push(j.done) });
      expect(r.slug).toBe("phone-film");
      expect(rendered).toBe("phone-film");
      expect(new TextDecoder().decode(r.mp4)).toBe("fake-mp4");
    } finally {
      await running.close();
    }
  });
});
