import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AiProviderError,
  completeWithAi,
  type FetchLike,
  forgetAiKey,
  listAiModels,
  loadAiConnection,
  maskKey,
  saveAiConnection,
  scrubSecret,
} from "../src/ai/aiProviders.js";
import { generateFilmIntentWithApi } from "../src/ai/intentGeneration.js";

const FAKE_KEY = "test-key-0000-not-real-1234";

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function mockFetch(responder: (url: string, body: Record<string, unknown>) => { status?: number; json: unknown }): { fetchImpl: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const r = responder(url, body);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}

const gemini = (text: string) => ({ json: { candidates: [{ content: { parts: [{ text }] } }] } });
const openai = (text: string) => ({ json: { choices: [{ message: { content: text } }] } });

const INTENT = {
  title: "Why do cats purr?",
  hook: "That rumble is a tiny engine.",
  logline: "Cats purr by twitching their voice-box muscles.",
  world: { place: "a sunny living room", setting: "indoor", scale: "room", timeOfDay: "afternoon", weather: "clear", mood: "warm" },
  beats: [
    { narration: "That rumble is a tiny engine.", visual: "A cat curls on a sofa", function: "establish" },
    { narration: "Muscles in the voice box twitch fast.", visual: "X-ray of the throat", function: "xray" },
  ],
  sources: [
    { claim: "Cats purr by twitching the muscles of the larynx", citation: "Encyclopaedia Britannica, 'Purring'" },
    { claim: "The purr is made while breathing in and out", citation: "Wikipedia, 'Purr'" },
  ],
};

describe("AI providers", () => {
  it("calls Gemini with the key in a header, never in the URL", async () => {
    const { fetchImpl, calls } = mockFetch(() => gemini("hello"));
    const out = await completeWithAi({ provider: "gemini", apiKey: FAKE_KEY, model: "gemini-test" }, "hi", { fetchImpl, json: true });
    expect(out).toBe("hello");
    expect(calls[0]!.url).toContain("/models/gemini-test:generateContent");
    expect(calls[0]!.url).not.toContain(FAKE_KEY);
    expect((calls[0]!.init!.headers as Record<string, string>)["x-goog-api-key"]).toBe(FAKE_KEY);
  });

  it("calls OpenRouter and OpenAI-compatible chat completions", async () => {
    const { fetchImpl, calls } = mockFetch(() => openai("ok"));
    await completeWithAi({ provider: "openrouter", apiKey: FAKE_KEY, model: "x/y:free" }, "hi", { fetchImpl });
    await completeWithAi({ provider: "openai_compatible", apiKey: "", model: "llama", baseUrl: "http://localhost:11434/v1/" }, "hi", { fetchImpl });
    expect(calls[0]!.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[1]!.url).toBe("http://localhost:11434/v1/chat/completions");
    expect((calls[1]!.init!.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("refuses plain-http remote servers", async () => {
    const { fetchImpl, calls } = mockFetch(() => openai("ok"));
    await expect(
      completeWithAi({ provider: "openai_compatible", apiKey: FAKE_KEY, model: "m", baseUrl: "http://evil.example/v1" }, "hi", { fetchImpl }),
    ).rejects.toBeInstanceOf(AiProviderError);
    expect(calls).toHaveLength(0);
  });

  it("never echoes the key in an error message", async () => {
    const { fetchImpl } = mockFetch(() => ({ status: 401, json: { error: { message: `API key ${FAKE_KEY} is invalid` } } }));
    const err = await completeWithAi({ provider: "gemini", apiKey: FAKE_KEY, model: "m" }, "hi", { fetchImpl }).then(
      () => { throw new Error("expected a failure"); },
      (e: unknown) => e as AiProviderError,
    );
    expect(err).toBeInstanceOf(AiProviderError);
    expect(err.kind).toBe("auth");
    expect(err.message).not.toContain(FAKE_KEY);
    expect(scrubSecret(`Bearer ${FAKE_KEY} and ?key=${FAKE_KEY}`, "")).not.toContain(FAKE_KEY);
  });

  it("maps quota errors and lists free models first", async () => {
    const quota = mockFetch(() => ({ status: 429, json: { error: "rate limited" } }));
    const q = await completeWithAi({ provider: "openrouter", apiKey: FAKE_KEY, model: "m" }, "hi", { fetchImpl: quota.fetchImpl }).then(
      () => { throw new Error("expected a failure"); },
      (e: unknown) => e as AiProviderError,
    );
    expect(q.kind).toBe("quota");
    const list = mockFetch(() => ({ json: { data: [{ id: "paid/model", name: "Paid" }, { id: "free/model:free", name: "Free" }] } }));
    const models = await listAiModels({ provider: "openrouter", apiKey: FAKE_KEY }, { fetchImpl: list.fetchImpl });
    expect(models[0]).toEqual({ id: "free/model:free", label: "Free", free: true });
  });
});

describe("on-device key storage", () => {
  const g = globalThis as unknown as { localStorage?: MemoryStorage; sessionStorage?: MemoryStorage };
  beforeEach(() => {
    g.localStorage = new MemoryStorage();
    g.sessionStorage = new MemoryStorage();
  });
  afterEach(() => {
    delete g.localStorage;
    delete g.sessionStorage;
  });

  it("remembers on this device, or only for this session, and forgets", () => {
    saveAiConnection({ provider: "gemini", apiKey: FAKE_KEY, model: "m" }, true);
    expect(loadAiConnection()).toMatchObject({ provider: "gemini", apiKey: FAKE_KEY, remembered: true });
    saveAiConnection({ provider: "gemini", apiKey: FAKE_KEY, model: "m" }, false);
    expect(g.localStorage!.getItem("mehan-studio-ai-connection-v1")).toBeNull();
    expect(loadAiConnection()).toMatchObject({ remembered: false });
    forgetAiKey();
    expect(loadAiConnection()).toBeNull();
    expect(maskKey(FAKE_KEY)).toBe("test…1234");
  });
});

describe("generateFilmIntentWithApi", () => {
  const base = { idea: "Why do cats purr?", lang: "en" as const, aspect: "16:9" as const, duration: "short15s" as const };

  it("express: one call, valid intent", async () => {
    const { fetchImpl, calls } = mockFetch(() => gemini("```json\n" + JSON.stringify(INTENT) + "\n```"));
    const r = await generateFilmIntentWithApi({ provider: "gemini", apiKey: FAKE_KEY, model: "m" }, { ...base, mode: "express", fetchImpl });
    expect(r.intake.ok).toBe(true);
    expect(r.calls).toBe(1);
    expect(calls).toHaveLength(1);
  });

  it("express: repairs a reply that forgot the place", async () => {
    const { world: _w, ...noWorld } = INTENT;
    let n = 0;
    const { fetchImpl } = mockFetch(() => openai(JSON.stringify(n++ === 0 ? noWorld : INTENT)));
    const r = await generateFilmIntentWithApi({ provider: "openrouter", apiKey: FAKE_KEY, model: "m:free" }, { ...base, mode: "express", fetchImpl });
    expect(r.calls).toBe(2);
    expect(r.intake.ok).toBe(true);
    expect(r.intake.needsRepair).toBe(false);
    expect(r.intake.intent!.locations[0]!.place).toBe("a sunny living room");
  });

  it("step-by-step: three calls merged, with earlier answers as context", async () => {
    const answers = [
      { title: INTENT.title, hook: INTENT.hook, logline: INTENT.logline, beats: INTENT.beats.map((b, i) => ({ id: `b0${i + 1}`, ...b })), sources: INTENT.sources },
      { world: INTENT.world },
      { cast: [{ id: "vet", name: "Vet", look: "alamehan" }], props: [{ id: "cat", name: "Cat" }], beatDetails: [{ id: "b02", speaker: "actor:vet", focus: "cat" }] },
    ];
    let n = 0;
    const { fetchImpl, calls } = mockFetch(() => gemini(JSON.stringify(answers[n++])));
    const progress: string[] = [];
    const r = await generateFilmIntentWithApi(
      { provider: "gemini", apiKey: FAKE_KEY, model: "m" },
      { ...base, mode: "step", fetchImpl, onProgress: (p) => progress.push(p.phase === "asking" ? String(p.step) : p.phase) },
    );
    expect(r.intake.ok).toBe(true);
    expect(r.intake.needsRepair).toBe(false);
    expect(r.intake.intent!.beats[1]!.speaker).toBe("actor:vet");
    expect(progress).toEqual(["story", "world", "cast_props", "done"]);
    const thirdPrompt = JSON.stringify(JSON.parse(String(calls[2]!.init!.body)));
    expect(thirdPrompt).toContain("a sunny living room");
    const secondPrompt = JSON.stringify(JSON.parse(String(calls[1]!.init!.body)));
    expect(secondPrompt).toContain("tiny engine");
    expect(secondPrompt).not.toContain("World:");
  });
});
