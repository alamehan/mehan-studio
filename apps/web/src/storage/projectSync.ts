/**
 * Film sync between devices through the owner's private GitHub repo (see `githubRepoSync.ts`).
 *
 * Each local film is linked to its file in the repo: the remote name, the blob it last matched
 * and the film's content fingerprint at that moment. That tells apart "changed here", "changed
 * on another device" and "changed on both", so nothing is overwritten silently:
 * - push: refused with a conflict if the repo copy moved on since this device last synced;
 * - pull: updates the linked film in place only if it has no unsynced local edits; otherwise
 *   the user chooses (take theirs as a copy, or replace mine).
 *
 * Settings (repo, branch, token) live in this device's IndexedDB only.
 */
import { GithubRepoSync, type GithubSyncConfig, type RemoteProject } from "./githubRepoSync.js";

export interface SyncLink {
  remoteSlug: string;
  sha: string;
  fingerprint: string;
  syncedAt: string;
}

export interface SyncBackend {
  kvGet<T>(key: string): Promise<T | undefined>;
  kvSet<T>(key: string, value: T): Promise<void>;
  kvDelete(key: string): Promise<void>;
  exportFilm(slug: string): Promise<Uint8Array>;
  importFilm(bytes: Uint8Array, replaceSlug?: string): Promise<{ slug: string }>;
  fingerprint(slug: string): Promise<string | null>;
}

const SETTINGS_KEY = "github-sync.settings";
const LINKS_KEY = "github-sync.links";

export type PushOutcome = { status: "pushed" | "unchanged" } | { status: "conflict" };
export type PullOutcome =
  | { status: "imported"; slug: string }
  | { status: "updated"; slug: string }
  | { status: "up-to-date"; slug: string }
  | { status: "conflict"; slug: string };

export interface RemoteFilm extends RemoteProject {
  /** The local film linked to this file, if any. */
  localSlug?: string;
  /** The repo copy changed since this device last synced it. */
  remoteChanged: boolean;
}

export class ProjectSync {
  constructor(
    private readonly backend: SyncBackend,
    private readonly makeClient: (c: GithubSyncConfig) => GithubRepoSync = (c) => new GithubRepoSync(c),
  ) {}

  async settings(): Promise<GithubSyncConfig | undefined> {
    return this.backend.kvGet<GithubSyncConfig>(SETTINGS_KEY);
  }

  /** Verifies the token reaches a private repo, then saves the settings on this device. */
  async connect(config: GithubSyncConfig): Promise<void> {
    await this.makeClient(config).verify();
    await this.backend.kvSet(SETTINGS_KEY, { repo: config.repo, branch: config.branch ?? "main", token: config.token });
  }

  async disconnect(): Promise<void> {
    await this.backend.kvDelete(SETTINGS_KEY);
    await this.backend.kvDelete(LINKS_KEY);
  }

  private async client(): Promise<GithubRepoSync> {
    const s = await this.settings();
    if (!s) throw new Error("Connect a private GitHub repository first.");
    return this.makeClient(s);
  }

  private async links(): Promise<Record<string, SyncLink>> {
    return (await this.backend.kvGet<Record<string, SyncLink>>(LINKS_KEY)) ?? {};
  }

  private async setLink(localSlug: string, link: SyncLink): Promise<void> {
    const all = await this.links();
    // One local film per repo file.
    for (const [k, v] of Object.entries(all)) if (v.remoteSlug === link.remoteSlug && k !== localSlug) delete all[k];
    all[localSlug] = link;
    await this.backend.kvSet(LINKS_KEY, all);
  }

  async linkOf(localSlug: string): Promise<SyncLink | undefined> {
    return (await this.links())[localSlug];
  }

  async listRemote(): Promise<RemoteFilm[]> {
    const [remote, links] = await Promise.all([(await this.client()).list(), this.links()]);
    return remote.map((r) => {
      const local = Object.entries(links).find(([, l]) => l.remoteSlug === r.slug);
      return { ...r, ...(local ? { localSlug: local[0] } : {}), remoteChanged: !local || local[1].sha !== r.sha };
    });
  }

  /** Sends a local film to the repo. `force` replaces a repo copy that moved on. */
  async push(localSlug: string, options: { force?: boolean } = {}): Promise<PushOutcome> {
    const client = await this.client();
    const link = await this.linkOf(localSlug);
    const remoteSlug = link?.remoteSlug ?? localSlug;
    const bytes = await this.backend.exportFilm(localSlug);
    const r = await client.push(remoteSlug, bytes, {
      ...(link ? { baseSha: link.sha } : {}),
      ...(options.force ? { force: true } : {}),
      message: `Sync ${remoteSlug}`,
    });
    if (r.status === "conflict") return { status: "conflict" };
    const fingerprint = (await this.backend.fingerprint(localSlug)) ?? "";
    await this.setLink(localSlug, { remoteSlug, sha: r.sha, fingerprint, syncedAt: new Date().toISOString() });
    return { status: r.status };
  }

  /**
   * Brings a repo film to this device. A linked film without local edits is updated in place;
   * one with unsynced edits is left alone unless `mode` says otherwise ("copy" imports the repo
   * version as a new film, "replace" overwrites the local edits).
   */
  async pull(remote: Pick<RemoteFilm, "slug" | "sha">, mode: "safe" | "copy" | "replace" = "safe"): Promise<PullOutcome> {
    const client = await this.client();
    const links = await this.links();
    const linked = Object.entries(links).find(([, l]) => l.remoteSlug === remote.slug);
    const localSlug = linked?.[0];
    if (localSlug && mode !== "copy") {
      const link = linked![1];
      const current = await this.backend.fingerprint(localSlug);
      const localEdited = current !== null && current !== link.fingerprint;
      if (link.sha === remote.sha && current !== null) return { status: "up-to-date", slug: localSlug };
      if (localEdited && mode === "safe") return { status: "conflict", slug: localSlug };
    }
    const bytes = await client.pull(remote);
    const replace = localSlug && mode !== "copy" ? localSlug : undefined;
    const { slug } = await this.backend.importFilm(bytes, replace);
    if (mode !== "copy" || !localSlug) {
      const fingerprint = (await this.backend.fingerprint(slug)) ?? "";
      await this.setLink(slug, { remoteSlug: remote.slug, sha: remote.sha, fingerprint, syncedAt: new Date().toISOString() });
    }
    return { status: replace ? "updated" : "imported", slug };
  }
}
