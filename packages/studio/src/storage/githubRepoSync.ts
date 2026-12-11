/**
 * Private GitHub repo sync for `.mehan` projects: start a film on a phone, open it on a laptop.
 *
 * - Talks to the GitHub REST API straight from the browser with a fine-grained personal access
 *   token scoped to ONE private repo (Contents: read and write). No server in between.
 * - The token stays on this device (IndexedDB, never in `.mehan`, never synced, never logged);
 *   error messages are scrubbed of it.
 * - Writes go through the Git Data API (blob → tree → commit → ref), so a project can be up to
 *   GitHub's 100 MB blob limit; the ref update is a fast-forward and retried on a race, so two
 *   devices never overwrite each other's commits.
 * - A film whose remote copy changed since this device last pulled it is not overwritten: the
 *   push reports a conflict and the user chooses (keep both, take remote, take local).
 */

export const GITHUB_API = "https://api.github.com";
/** Where projects live in the repo. */
export const SYNC_DIR = "mehan-projects";
const MAX_BLOB_BYTES = 95 * 1024 * 1024;

export interface GithubSyncConfig {
  /** `owner/name` of the private repo. */
  repo: string;
  /** Branch to sync (default `main`). */
  branch?: string;
  /** Fine-grained PAT. Device-only. */
  token: string;
}

export interface RemoteProject {
  slug: string;
  path: string;
  /** Git blob sha of the remote file (changes whenever the file changes). */
  sha: string;
  size: number;
}

export type PushResult =
  | { status: "pushed"; sha: string; commit: string }
  | { status: "unchanged"; sha: string }
  | { status: "conflict"; remoteSha: string };

export class GithubSyncError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GithubSyncError";
    this.status = status;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RE = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._/-]{1,120}$/;

export function validateSyncConfig(config: GithubSyncConfig): void {
  if (!REPO_RE.test(config.repo)) throw new GithubSyncError("Repository must look like owner/name.", 400);
  if (config.branch !== undefined && !BRANCH_RE.test(config.branch)) throw new GithubSyncError("Invalid branch name.", 400);
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,255}$/.test(config.token)) {
    throw new GithubSyncError("That does not look like a GitHub token (github_pat_… or ghp_…).", 400);
  }
}

/** Git blob sha-1 of some bytes (`blob <len>\0<bytes>`), to tell whether a file changed. */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const all = new Uint8Array(header.byteLength + bytes.byteLength);
  all.set(header);
  all.set(bytes, header.byteLength);
  const digest = await crypto.subtle.digest("SHA-1", all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export class GithubRepoSync {
  private readonly repo: string;
  private readonly branch: string;
  private readonly token: string;
  private readonly fetchFn: FetchLike;

  constructor(config: GithubSyncConfig, fetchFn: FetchLike = (i, init) => fetch(i, init)) {
    validateSyncConfig(config);
    this.repo = config.repo;
    this.branch = config.branch ?? "main";
    this.token = config.token;
    this.fetchFn = fetchFn;
  }

  private scrub(text: string): string {
    return text.split(this.token).join("[token]");
  }

  private async api<T>(method: string, path: string, body?: unknown, accept = "application/vnd.github+json"): Promise<T> {
    let resp: Response;
    try {
      resp = await this.fetchFn(`${GITHUB_API}/repos/${this.repo}${path}`, {
        method,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${this.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      throw new GithubSyncError(this.scrub(`GitHub is unreachable: ${err instanceof Error ? err.message : String(err)}`), 0);
    }
    if (!resp.ok) {
      const payload = (await resp.json().catch(() => ({}))) as { message?: string };
      const hint =
        resp.status === 401
          ? "The token was rejected (expired or revoked)."
          : resp.status === 403
            ? "The token cannot do this (it needs Contents: read and write on this repo)."
            : resp.status === 404
              ? "Repository or branch not found (or the token cannot see it)."
              : (payload.message ?? `HTTP ${resp.status}`);
      throw new GithubSyncError(this.scrub(hint), resp.status);
    }
    return (await resp.json()) as T;
  }

  /** Checks the token reaches the repo and that the repo is private. */
  async verify(): Promise<{ private: boolean; defaultBranch: string }> {
    const r = await this.api<{ private: boolean; default_branch: string }>("GET", "");
    if (!r.private) throw new GithubSyncError("This repository is public. Projects sync only to a private repository.", 400);
    return { private: r.private, defaultBranch: r.default_branch };
  }

  private async headCommit(): Promise<{ commitSha: string; treeSha: string } | null> {
    try {
      const ref = await this.api<{ object: { sha: string } }>("GET", `/git/ref/heads/${encodeURIComponent(this.branch).replace(/%2F/g, "/")}`);
      const commit = await this.api<{ tree: { sha: string } }>("GET", `/git/commits/${ref.object.sha}`);
      return { commitSha: ref.object.sha, treeSha: commit.tree.sha };
    } catch (err) {
      // An empty repository has no branch yet.
      if (err instanceof GithubSyncError && (err.status === 404 || err.status === 409)) return null;
      throw err;
    }
  }

  /** The projects in the repo (`mehan-projects/<slug>.mehan`). */
  async list(): Promise<RemoteProject[]> {
    const head = await this.headCommit();
    if (!head) return [];
    const tree = await this.api<{ tree: Array<{ path: string; type: string; sha: string; size?: number }> }>(
      "GET",
      `/git/trees/${head.treeSha}?recursive=1`,
    );
    const out: RemoteProject[] = [];
    for (const t of tree.tree) {
      const m = new RegExp(`^${SYNC_DIR}/([a-z0-9][a-z0-9-]*)\\.mehan$`).exec(t.path);
      if (t.type === "blob" && m) out.push({ slug: m[1]!, path: t.path, sha: t.sha, size: t.size ?? 0 });
    }
    return out.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  /** Downloads a project's bytes by blob sha. */
  async pull(project: Pick<RemoteProject, "sha">): Promise<Uint8Array> {
    if (!/^[0-9a-f]{40}$/.test(project.sha)) throw new GithubSyncError("Invalid blob id.", 400);
    const blob = await this.api<{ content: string; encoding: string }>("GET", `/git/blobs/${project.sha}`);
    if (blob.encoding !== "base64") throw new GithubSyncError("Unexpected blob encoding.", 500);
    return fromBase64(blob.content);
  }

  /**
   * Pushes a project. `baseSha` is the remote blob this device last pulled or pushed (undefined
   * for a film the repo has never seen): if the remote changed since, nothing is written and a
   * conflict is reported. `force` overwrites (the user chose "keep mine").
   */
  async push(slug: string, bytes: Uint8Array, options: { baseSha?: string; force?: boolean; message?: string } = {}): Promise<PushResult> {
    if (!SLUG_RE.test(slug)) throw new GithubSyncError("Invalid film slug.", 400);
    if (bytes.byteLength > MAX_BLOB_BYTES) throw new GithubSyncError("This project is larger than GitHub's 100 MB file limit.", 413);
    const path = `${SYNC_DIR}/${slug}.mehan`;
    const localSha = await gitBlobSha(bytes);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const head = await this.headCommit();
      const remote = head ? (await this.list()).find((p) => p.path === path) : undefined;
      if (remote?.sha === localSha) return { status: "unchanged", sha: localSha };
      if (remote && !options.force && remote.sha !== options.baseSha) return { status: "conflict", remoteSha: remote.sha };
      const blob = await this.api<{ sha: string }>("POST", "/git/blobs", { content: toBase64(bytes), encoding: "base64" });
      const tree = await this.api<{ sha: string }>("POST", "/git/trees", {
        ...(head ? { base_tree: head.treeSha } : {}),
        tree: [{ path, mode: "100644", type: "blob", sha: blob.sha }],
      });
      const commit = await this.api<{ sha: string }>("POST", "/git/commits", {
        message: options.message ?? `Sync ${slug}`,
        tree: tree.sha,
        parents: head ? [head.commitSha] : [],
      });
      try {
        if (head) {
          await this.api("PATCH", `/git/refs/heads/${this.branch}`, { sha: commit.sha, force: false });
        } else {
          await this.api("POST", "/git/refs", { ref: `refs/heads/${this.branch}`, sha: commit.sha });
        }
        return { status: "pushed", sha: blob.sha, commit: commit.sha };
      } catch (err) {
        // Another device moved the branch between our read and our write: re-read and retry.
        if (err instanceof GithubSyncError && (err.status === 422 || err.status === 409)) continue;
        throw err;
      }
    }
    throw new GithubSyncError("The repository kept changing while syncing; try again.", 409);
  }
}
