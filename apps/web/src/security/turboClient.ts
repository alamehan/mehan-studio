/**
 * Turbo client: the web app's side of `mstudio node`. Pairing comes from the link the node prints
 * (`…#turbo=<node url>&key=<session key>`); the fragment never reaches any server, is read once
 * at boot and removed from the address bar. The pairing lives in this tab's session storage only
 * (the key changes every time the node restarts).
 */

export interface TurboPairing {
  /** `http://127.0.0.1:<port>` or `http://localhost:<port>`. */
  base: string;
  key: string;
}

export interface TurboJob {
  id: string;
  slug: string;
  quality: "final" | "draft";
  status: "running" | "done" | "failed" | "cancelled";
  done: number;
  total: number;
  elapsedSec: number;
  error?: string;
}

const STORAGE_KEY = "mstudio.turbo";
const KEY_RX = /^[0-9a-f]{64}$/;

/** Only a node on this machine may be paired. */
export function parseTurboBase(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" || (u.hostname !== "127.0.0.1" && u.hostname !== "localhost")) return null;
    const port = Number(u.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Reads a pairing from a URL fragment (`#turbo=…&key=…`); null when absent or invalid. */
export function parseTurboFragment(hash: string): TurboPairing | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const base = parseTurboBase(params.get("turbo") ?? "");
  const key = params.get("key") ?? "";
  return base && KEY_RX.test(key) ? { base, key } : null;
}

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** Boot: adopt a pairing from the fragment (and clean the URL), else the tab's saved one. */
export function loadTurboPairing(
  loc: { hash: string; pathname: string; search: string } | undefined = typeof location !== "undefined" ? location : undefined,
  storage: StorageLike | undefined = typeof sessionStorage !== "undefined" ? sessionStorage : undefined,
  replaceUrl: (url: string) => void = (url) => history.replaceState(null, "", url),
): TurboPairing | null {
  const fromHash = loc ? parseTurboFragment(loc.hash) : null;
  if (fromHash && loc) {
    storage?.setItem(STORAGE_KEY, JSON.stringify(fromHash));
    replaceUrl(`${loc.pathname}${loc.search}`);
    return fromHash;
  }
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null") as TurboPairing | null;
    if (saved && parseTurboBase(saved.base) === saved.base && KEY_RX.test(saved.key)) return saved;
  } catch {
    // ignore a damaged entry
  }
  return null;
}

let bootPairing: TurboPairing | null | undefined;

/** Call once at startup, before anything reads the URL: adopts and hides a pairing link. */
export function adoptTurboPairingAtBoot(): TurboPairing | null {
  if (bootPairing === undefined) {
    try {
      bootPairing = loadTurboPairing();
    } catch {
      bootPairing = null;
    }
    // A pairing link opened in a tab that already shows the studio only changes the fragment.
    if (typeof window !== "undefined") {
      window.addEventListener("hashchange", () => {
        let next: TurboPairing | null = null;
        try {
          next = parseTurboFragment(location.hash) ? loadTurboPairing() : null;
        } catch {
          next = null;
        }
        if (!next) return;
        bootPairing = next;
        for (const fn of pairingListeners) fn(next);
      });
    }
  }
  return bootPairing;
}

const pairingListeners = new Set<(p: TurboPairing) => void>();

/** Calls `fn` when a new pairing link is opened in this tab; returns the unsubscribe. */
export function onTurboPairing(fn: (p: TurboPairing) => void): () => void {
  pairingListeners.add(fn);
  return () => pairingListeners.delete(fn);
}

/** The pairing for this tab, if any. */
export function getTurboPairing(): TurboPairing | null {
  return adoptTurboPairingAtBoot();
}

export function forgetTurboPairing(storage: StorageLike | undefined = typeof sessionStorage !== "undefined" ? sessionStorage : undefined): void {
  storage?.removeItem(STORAGE_KEY);
  bootPairing = null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class TurboClient {
  constructor(
    readonly pairing: TurboPairing,
    private readonly fetchFn: FetchLike = (i, init) => fetch(i, init),
  ) {}

  private async call<T>(method: "GET" | "POST", route: string, body?: BodyInit, contentType?: string): Promise<T> {
    let resp: Response;
    try {
      resp = await this.fetchFn(`${this.pairing.base}/__studio/api/turbo/${route}`, {
        method,
        headers: { "X-Studio-Token": this.pairing.key, ...(contentType ? { "Content-Type": contentType } : {}) },
        ...(body !== undefined ? { body } : {}),
      });
    } catch {
      throw new Error("Turbo node is not reachable. Is `mstudio node` still running on this PC?");
    }
    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      throw new Error(resp.status === 403 ? "Turbo refused the pairing (restart pairing from the node's link)." : String(json.error ?? `HTTP ${resp.status}`));
    }
    return json as T;
  }

  status(): Promise<{ ok: boolean; capabilities: string[]; running?: TurboJob }> {
    return this.call("GET", "status");
  }

  /** An Indonesian voice (Edge neural) made on the node: MP3 plus the time of every word. */
  voice(text: string, voiceId: string, speed?: number): Promise<{ mp3Base64: string; words: { text: string; startSec: number; endSec: number }[] }> {
    return this.call("POST", "voice", JSON.stringify({ text, voiceId, ...(speed ? { speed } : {}) }), "application/json");
  }

  /** Sends a `.mehan` project; returns the film's slug on the node. */
  async sendProject(bytes: Uint8Array): Promise<string> {
    const r = await this.call<{ slug: string }>("POST", "import", bytes as unknown as BodyInit, "application/octet-stream");
    return r.slug;
  }

  async startRender(slug: string, quality: "final" | "draft" = "final"): Promise<TurboJob> {
    return (await this.call<{ job: TurboJob }>("POST", "render", JSON.stringify({ slug, quality }), "application/json")).job;
  }

  async job(id: string): Promise<TurboJob> {
    return (await this.call<{ job: TurboJob }>("GET", `job?id=${encodeURIComponent(id)}`)).job;
  }

  async cancel(id: string): Promise<void> {
    await this.call("POST", "cancel", JSON.stringify({ id }), "application/json");
  }

  async download(id: string): Promise<Uint8Array> {
    const resp = await this.fetchFn(`${this.pairing.base}/__studio/api/turbo/download?id=${encodeURIComponent(id)}`, {
      headers: { "X-Studio-Token": this.pairing.key },
    });
    if (!resp.ok) throw new Error("The rendered film could not be downloaded from Turbo.");
    return new Uint8Array(await resp.arrayBuffer());
  }

  /** Whole flow: send, render, follow progress, download. */
  async renderProject(
    bytes: Uint8Array,
    opts: { quality?: "final" | "draft"; onProgress?: (job: TurboJob) => void; signal?: AbortSignal; pollMs?: number } = {},
  ): Promise<{ slug: string; mp4: Uint8Array }> {
    const slug = await this.sendProject(bytes);
    let job = await this.startRender(slug, opts.quality ?? "final");
    const onAbort = () => void this.cancel(job.id).catch(() => undefined);
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      while (job.status === "running") {
        opts.onProgress?.(job);
        await new Promise((r) => setTimeout(r, opts.pollMs ?? 1000));
        job = await this.job(job.id);
      }
      opts.onProgress?.(job);
      if (job.status !== "done") throw new Error(job.error ?? `Turbo render ${job.status}.`);
      return { slug, mp4: await this.download(job.id) };
    } finally {
      opts.signal?.removeEventListener("abort", onAbort);
    }
  }
}
