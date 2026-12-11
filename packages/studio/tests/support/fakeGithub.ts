import { createHash } from "node:crypto";

/**
 * A minimal in-memory GitHub (Git Data API) for one repo, enough for `GithubRepoSync`: shared by
 * the unit tests and the cross-device E2E (where it answers the browser's calls to the API).
 */
export function fakeGithub(opts: { token: string; repo?: string; isPrivate?: boolean; empty?: boolean }) {
  const repoPath = `https://api.github.com/repos/${opts.repo ?? "me/films"}`;
  const blobs = new Map<string, Buffer>();
  const trees = new Map<string, Array<{ path: string; sha: string; size: number }>>();
  const commits = new Map<string, { tree: string; parents: string[] }>();
  let head: string | null = null;
  let seq = 0;
  const id = (kind: string) => createHash("sha1").update(`${kind}${seq++}`).digest("hex");
  const blobSha = (b: Buffer) => createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest("hex");
  if (!opts.empty) {
    const t = id("tree");
    trees.set(t, [{ path: "README.md", sha: id("b"), size: 3 }]);
    head = id("commit");
    commits.set(head, { tree: t, parents: [] });
  }
  /** Hook to simulate another device committing between our read and our write. */
  let beforeRefUpdate: (() => void) | null = null;
  const calls: string[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? "GET";
    const auth = new Headers(init?.headers).get("Authorization");
    if (auth !== `Bearer ${opts.token}`) return json(401, { message: "Bad credentials" });
    if (!url.startsWith(repoPath)) return json(404, { message: "Not Found" });
    const path = url.slice(repoPath.length);
    calls.push(`${method} ${path}`);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (method === "GET" && path === "") return json(200, { private: opts.isPrivate ?? true, default_branch: "main" });
    if (method === "GET" && path === "/git/ref/heads/main") return head ? json(200, { object: { sha: head } }) : json(409, { message: "Git Repository is empty." });
    let m = /^\/git\/commits\/([0-9a-f]+)$/.exec(path);
    if (method === "GET" && m) return json(200, { tree: { sha: commits.get(m[1]!)!.tree } });
    m = /^\/git\/trees\/([0-9a-f]+)\?recursive=1$/.exec(path);
    if (method === "GET" && m) return json(200, { tree: trees.get(m[1]!)!.map((e) => ({ ...e, type: "blob" })) });
    m = /^\/git\/blobs\/([0-9a-f]+)$/.exec(path);
    if (method === "GET" && m) return json(200, { content: blobs.get(m[1]!)!.toString("base64"), encoding: "base64" });
    if (method === "POST" && path === "/git/blobs") {
      const b = Buffer.from(body.content, "base64");
      const sha = blobSha(b);
      blobs.set(sha, b);
      return json(201, { sha });
    }
    if (method === "POST" && path === "/git/trees") {
      const base = body.base_tree ? [...trees.get(body.base_tree)!] : [];
      for (const e of body.tree) {
        const i = base.findIndex((x) => x.path === e.path);
        const entry = { path: e.path, sha: e.sha, size: blobs.get(e.sha)!.length };
        if (i >= 0) base[i] = entry;
        else base.push(entry);
      }
      const sha = id("tree");
      trees.set(sha, base);
      return json(201, { sha });
    }
    if (method === "POST" && path === "/git/commits") {
      const sha = id("commit");
      commits.set(sha, { tree: body.tree, parents: body.parents });
      return json(201, { sha });
    }
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      if (beforeRefUpdate) {
        const f = beforeRefUpdate;
        beforeRefUpdate = null;
        f();
      }
      // Fast-forward only.
      if (!commits.get(body.sha)!.parents.includes(head!)) return json(422, { message: "Update is not a fast forward" });
      head = body.sha;
      return json(200, { object: { sha: head } });
    }
    if (method === "POST" && path === "/git/refs") {
      head = body.sha;
      return json(201, { object: { sha: head } });
    }
    return json(404, { message: "Not Found" });
  };
  /** Another device commits `path` directly on the branch. */
  const advance = (path: string, content: string) => {
    const b = Buffer.from(content);
    const sha = blobSha(b);
    blobs.set(sha, b);
    const base = head ? [...trees.get(commits.get(head)!.tree)!] : [];
    base.push({ path, sha, size: b.length });
    const t = id("tree");
    trees.set(t, base);
    const c = id("commit");
    commits.set(c, { tree: t, parents: head ? [head] : [] });
    head = c;
  };
  /** Paths and sizes of the files on the branch. */
  const files = () => (head ? trees.get(commits.get(head)!.tree)!.map((e) => ({ path: e.path, size: e.size })) : []);
  return {
    fetchFn,
    calls,
    advance,
    files,
    setBeforeRefUpdate: (f: () => void) => {
      beforeRefUpdate = f;
    },
  };
}
