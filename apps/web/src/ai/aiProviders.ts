/**
 * "My API key" path: call a free-tier model straight from the browser (no server, works on
 * GitHub Pages). Keys stay on this device only: they live in this browser's storage under their
 * own key, are never part of the project database or `.mehan` files, and are scrubbed from every
 * error message.
 */

export type AiProviderId = "gemini" | "openrouter" | "openai_compatible";

export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  /** Where the user gets a (free) key. */
  keyUrl: string;
  defaultModel: string;
  defaultBaseUrl?: string;
  note: string;
}

export const AI_PROVIDERS: readonly AiProviderInfo[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    defaultModel: "gemini-2.5-flash",
    note: "Free tier with a Google account.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyUrl: "https://openrouter.ai/keys",
    defaultModel: "",
    note: "Pick any model ending in :free.",
  },
  {
    id: "openai_compatible",
    label: "OpenAI-compatible",
    keyUrl: "",
    defaultModel: "",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    note: "Groq, Together, a local Ollama (http://localhost:11434/v1) or any /chat/completions server.",
  },
];

export interface AiConnection {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  /** Only for `openai_compatible`. */
  baseUrl?: string;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "auth" | "quota" | "network" | "bad_response" | "cors" | "aborted",
    readonly status?: number,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Remove the key (and anything that looks like a bearer token) from text before showing it. */
export function scrubSecret(text: string, apiKey: string): string {
  let out = text;
  if (apiKey && apiKey.length >= 4) out = out.split(apiKey).join("•••");
  return out.replace(/(Bearer\s+)[A-Za-z0-9._\-]{8,}/gi, "$1•••").replace(/([?&]key=)[^&\s"]+/gi, "$1•••");
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function isSafeBaseUrl(url: string): boolean {
  try {
    const u = new URL(url);
    // Plain http only for a model running on this machine; everything else must be https.
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
      const m = typeof j.error === "string" ? j.error : (j.error?.message ?? j.message);
      if (m) return m;
    } catch {
      // not JSON
    }
    return text.slice(0, 300);
  } catch {
    return "";
  }
}

function classifyStatus(status: number): AiProviderError["kind"] {
  if (status === 401 || status === 403) return "auth";
  if (status === 429 || status === 402) return "quota";
  return "bad_response";
}

export interface AiCompleteOptions {
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
  /** Ask the provider for JSON output when it supports it. */
  json?: boolean;
  timeoutMs?: number;
}

/** One prompt in, the model's text out. */
export async function completeWithAi(conn: AiConnection, prompt: string, opts: AiCompleteOptions = {}): Promise<string> {
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((i, init) => fetch(i, init));
  const key = conn.apiKey.trim();
  if (!key && conn.provider !== "openai_compatible") throw new AiProviderError("Add your API key first.", "auth");
  const model = conn.model.trim();
  if (!model) throw new AiProviderError("Choose a model first.", "bad_response");

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 120_000);

  let url: string;
  let init: RequestInit;
  if (conn.provider === "gemini") {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ""))}:generateContent`;
    init = {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.8, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
      }),
    };
  } else {
    const base = conn.provider === "openrouter" ? "https://openrouter.ai/api/v1" : trimSlash(conn.baseUrl ?? "");
    if (!isSafeBaseUrl(base)) {
      throw new AiProviderError("The server address must start with https:// (or http://localhost for a local model).", "bad_response");
    }
    url = `${base}/chat/completions`;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (key) headers.authorization = `Bearer ${key}`;
    if (conn.provider === "openrouter") headers["x-title"] = "Mehan Studio";
    init = {
      method: "POST",
      headers,
      body: JSON.stringify({ model, temperature: 0.8, messages: [{ role: "user", content: prompt }] }),
    };
  }

  try {
    let res: Response;
    try {
      res = await fetchImpl(url, { ...init, signal: controller.signal });
    } catch {
      if (controller.signal.aborted) {
        throw new AiProviderError(opts.signal?.aborted ? "Stopped." : "The AI took too long to answer.", "aborted");
      }
      throw new AiProviderError(
        conn.provider === "openai_compatible"
          ? "Could not reach the server. It may block browser requests (CORS) or be offline."
          : `Could not reach ${conn.provider === "gemini" ? "Gemini" : "OpenRouter"}. Check your connection.`,
        conn.provider === "openai_compatible" ? "cors" : "network",
      );
    }
    if (!res.ok) {
      const detail = scrubSecret(await readErrorMessage(res), key);
      const kind = classifyStatus(res.status);
      const lead =
        kind === "auth" ? "The key was refused." : kind === "quota" ? "The free quota is used up for now; try later or another model." : "The AI returned an error.";
      throw new AiProviderError(`${lead}${detail ? ` (${detail})` : ""}`, kind, res.status);
    }
    const data = (await res.json()) as Record<string, unknown>;
    const text = extractText(conn.provider, data);
    if (!text) {
      const blocked = conn.provider === "gemini" ? (data.promptFeedback as { blockReason?: string } | undefined)?.blockReason : undefined;
      throw new AiProviderError(blocked ? `The AI declined the request (${blocked}).` : "The AI returned an empty answer.", "bad_response");
    }
    return text;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

function extractText(provider: AiProviderId, data: Record<string, unknown>): string {
  if (provider === "gemini") {
    const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> | undefined;
    return (candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("")
      .trim();
  }
  const choices = data.choices as Array<{ message?: { content?: string | Array<{ text?: string }> } }> | undefined;
  const content = choices?.[0]?.message?.content;
  if (Array.isArray(content)) return content.map((c) => c.text ?? "").join("").trim();
  return (content ?? "").trim();
}

export interface AiModelOption {
  id: string;
  label: string;
  free: boolean;
}

/** List models the key can use (free ones first) so nobody has to type a model id. */
export async function listAiModels(conn: Omit<AiConnection, "model">, opts: { fetchImpl?: FetchLike; signal?: AbortSignal } = {}): Promise<AiModelOption[]> {
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((i, init) => fetch(i, init));
  const key = conn.apiKey.trim();
  let url: string;
  const headers: Record<string, string> = {};
  if (conn.provider === "gemini") {
    url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200";
    headers["x-goog-api-key"] = key;
  } else {
    const base = conn.provider === "openrouter" ? "https://openrouter.ai/api/v1" : trimSlash(conn.baseUrl ?? "");
    if (!isSafeBaseUrl(base)) return [];
    url = `${base}/models`;
    if (key) headers.authorization = `Bearer ${key}`;
  }
  let res: Response;
  try {
    res = await fetchImpl(url, { headers, ...(opts.signal ? { signal: opts.signal } : {}) });
  } catch {
    throw new AiProviderError("Could not load the model list.", "network");
  }
  if (!res.ok) {
    throw new AiProviderError(`Could not load the model list (${scrubSecret(await readErrorMessage(res), key)}).`, classifyStatus(res.status), res.status);
  }
  const data = (await res.json()) as Record<string, unknown>;
  let models: AiModelOption[];
  if (conn.provider === "gemini") {
    const list = (data.models as Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>) ?? [];
    models = list
      .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent") && /gemini/i.test(m.name) && !/embedding|image|tts|audio|live/i.test(m.name))
      .map((m) => {
        const id = m.name.replace(/^models\//, "");
        return { id, label: m.displayName ?? id, free: /flash/i.test(id) };
      });
  } else {
    const list = (data.data as Array<{ id: string; name?: string; pricing?: { prompt?: string; completion?: string } }>) ?? [];
    models = list.map((m) => ({
      id: m.id,
      label: m.name ?? m.id,
      free: m.id.endsWith(":free") || (m.pricing?.prompt === "0" && m.pricing?.completion === "0"),
    }));
  }
  return models.sort((a, b) => Number(b.free) - Number(a.free) || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------------------------
// On-device key storage (never synced, never exported)

const STORAGE_KEY = "mehan-studio-ai-connection-v1";

interface StoredConnection {
  provider: AiProviderId;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

function storage(remember: boolean): Storage | null {
  try {
    return remember ? globalThis.localStorage : globalThis.sessionStorage;
  } catch {
    return null;
  }
}

/** Load the saved connection; the key comes from this device only. */
export function loadAiConnection(): (AiConnection & { remembered: boolean }) | null {
  for (const remember of [true, false]) {
    const raw = storage(remember)?.getItem(STORAGE_KEY);
    if (!raw) continue;
    try {
      const s = JSON.parse(raw) as StoredConnection;
      if (!AI_PROVIDERS.some((p) => p.id === s.provider)) continue;
      return {
        provider: s.provider,
        model: s.model ?? "",
        apiKey: s.apiKey ?? "",
        ...(s.baseUrl ? { baseUrl: s.baseUrl } : {}),
        remembered: remember,
      };
    } catch {
      // ignore broken entries
    }
  }
  return null;
}

/**
 * Save the connection. `remember: true` keeps the key in this browser until "Forget key";
 * `false` keeps it only for this tab session.
 */
export function saveAiConnection(conn: AiConnection, remember: boolean): void {
  const value: StoredConnection = {
    provider: conn.provider,
    model: conn.model,
    ...(conn.baseUrl ? { baseUrl: conn.baseUrl } : {}),
    apiKey: conn.apiKey,
  };
  storage(remember)?.setItem(STORAGE_KEY, JSON.stringify(value));
  storage(!remember)?.removeItem(STORAGE_KEY);
}

export function forgetAiKey(): void {
  storage(true)?.removeItem(STORAGE_KEY);
  storage(false)?.removeItem(STORAGE_KEY);
}

/** For display only: "AIza…3f9Q". */
export function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return k ? "•••" : "";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}

// ---------------------------------------------------------------------------------------------
// The Gemini key for voices (Indonesian lines on the web), kept like the AI key: this device only.

const VOICE_KEY_STORAGE = "mehan-studio-voice-key-v1";

/** The Gemini key voices use: its own, else the AI connection's when that is Gemini. */
export function loadVoiceKey(): { apiKey: string; shared: boolean } | null {
  for (const remember of [true, false]) {
    const k = storage(remember)?.getItem(VOICE_KEY_STORAGE)?.trim();
    if (k) return { apiKey: k, shared: false };
  }
  const ai = loadAiConnection();
  return ai?.provider === "gemini" && ai.apiKey.trim() ? { apiKey: ai.apiKey.trim(), shared: true } : null;
}

export function saveVoiceKey(apiKey: string, remember = true): void {
  storage(remember)?.setItem(VOICE_KEY_STORAGE, apiKey.trim());
  storage(!remember)?.removeItem(VOICE_KEY_STORAGE);
}

export function forgetVoiceKey(): void {
  storage(true)?.removeItem(VOICE_KEY_STORAGE);
  storage(false)?.removeItem(VOICE_KEY_STORAGE);
}
