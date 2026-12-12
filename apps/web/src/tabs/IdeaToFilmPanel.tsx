import {
  buildExpressIntentPrompt,
  buildStepIntentPrompt,
  INTENT_STEPS,
  type IntentIntakeFix,
  type IntentStepId,
  intakeFilmIntent,
  mergeIntentParts,
  normalizeSmartQuotesAndInnerQuotes,
  repairTrailingCommasAndTruncation,
  stripMarkdownAndProse,
} from "@mehan-studio/pipeline/browser";
import type { FilmIntentV3 } from "@mehan-studio/schema";
import { Button, Collapsible, Segmented, Select, Switch, Textarea, TextField } from "@mehan-studio/ui";
import { AlertTriangle, Bot, Check, Copy, KeyRound, Lightbulb, Sparkles, Square, Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AI_PROVIDERS,
  type AiConnection,
  type AiModelOption,
  type AiProviderId,
  forgetAiKey,
  listAiModels,
  loadAiConnection,
  maskKey,
  saveAiConnection,
} from "../ai/aiProviders.js";
import { generateFilmIntentWithApi, type IntentGenerationProgress } from "../ai/intentGeneration.js";
import { isStaticWebStudioMode, studioPostJson } from "../security/studioRpcClient.js";
import { DESK_COPY } from "../i18n/deskCopy.js";
import { useStudioStore } from "../store/studioStore.js";
import { DeskStepHead } from "./deskParts.js";

/**
 * Idea → Film. One contract (Film Intent v2) for every AI path:
 *  - Copy prompt: any chat AI (BYOAI), Express or Step-by-step.
 *  - My API key: a free-tier model called from this browser.
 *  - AI Agent: Claude Code / Codex / Gemini CLI via `mstudio intent` or MCP tools.
 * The AI writes intent only; the studio validates it, fixes what it can and builds the film.
 */

type Path = "copy" | "api" | "agent";
type Mode = "express" | "step";
type Target = "new" | "current";
type Duration = FilmIntentV3["duration"];

interface IntakeReport {
  source: string;
  fixes: IntentIntakeFix[];
  ambiguities: string[];
  errors: string[];
  needsRepair: boolean;
  repairPrompt: string | null;
}

interface ApplyResponse {
  ok: boolean;
  slug?: string;
  intake: IntakeReport;
  warnings?: string[];
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function parseLoose(text: string): unknown {
  const repaired = repairTrailingCommasAndTruncation(
    normalizeSmartQuotesAndInnerQuotes(stripMarkdownAndProse(text).extracted).normalized,
  ).repaired;
  try {
    return JSON.parse(repaired);
  } catch {
    return null;
  }
}

export interface IdeaToFilmProps {
  /** Called with the film's slug once a plan was turned into a film. */
  onBuilt?: (slug: string) => void;
  /** Steps 1 and 2 are marked done once a film was built from this panel. */
  builtSlug?: string | null;
}

/** Steps 1 (Idea) and 2 (Plan with AI) of the Director's Desk. */
export function IdeaToFilmPanel({ onBuilt, builtSlug }: IdeaToFilmProps = {}) {
  const locale = useStudioStore((s) => s.locale);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const loadState = useStudioStore((s) => s.loadState);
  const showToast = useStudioStore((s) => s.showToast);
  const isId = locale === "id";
  const tr = (en: string, id: string) => (isId ? id : en);

  const [idea, setIdea] = useState("");
  const [lang, setLang] = useState<"en" | "id">(isId ? "id" : "en");
  const [aspect, setAspect] = useState<"16:9" | "9:16" | "1:1">("16:9");
  const [duration, setDuration] = useState<Duration>("standard");
  const [mode, setMode] = useState<Mode>("express");
  const [path, setPath] = useState<Path>("copy");
  const [target, setTarget] = useState<Target>("new");

  // Copy-prompt (BYOAI) state.
  const [stepIndex, setStepIndex] = useState(0);
  const [stepReplies, setStepReplies] = useState<string[]>(["", "", ""]);
  const [reply, setReply] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  // API key state (key never leaves this device; see aiProviders.ts).
  const saved = useMemo(() => loadAiConnection(), []);
  const [provider, setProvider] = useState<AiProviderId>(saved?.provider ?? "gemini");
  const [apiKey, setApiKey] = useState(saved?.apiKey ?? "");
  const [model, setModel] = useState(saved?.model || AI_PROVIDERS[0]!.defaultModel);
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? AI_PROVIDERS[2]!.defaultBaseUrl ?? "");
  const [remember, setRemember] = useState(saved?.remembered ?? true);
  const [models, setModels] = useState<AiModelOption[]>([]);
  const [progress, setProgress] = useState<IntentGenerationProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<IntakeReport | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const providerInfo = AI_PROVIDERS.find((p) => p.id === provider)!;
  const promptOpts = { idea: idea.trim(), lang, aspect, duration };

  /** Context for step N: only what earlier pasted answers actually decided. */
  const stepContext = (upTo: number): Partial<FilmIntentV3> | undefined => {
    const parts = stepReplies.slice(0, upTo).map(parseLoose).filter((p) => p !== null);
    if (parts.length === 0) return undefined;
    const sofar = intakeFilmIntent(mergeIntentParts(parts), { lang, aspect, duration, idea });
    if (!sofar.intent) return undefined;
    const decidedPlaces = parts.some((p) => typeof p === "object" && p !== null && ("locations" in p || "world" in p));
    return {
      title: sofar.intent.title,
      logline: sofar.intent.logline,
      beats: sofar.intent.beats,
      ...(decidedPlaces ? { locations: sofar.intent.locations } : {}),
    };
  };

  const currentPrompt = useMemo(() => {
    if (!promptOpts.idea) return "";
    if (mode === "express") return buildExpressIntentPrompt(promptOpts);
    return buildStepIntentPrompt(INTENT_STEPS[stepIndex]!, promptOpts, stepContext(stepIndex));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea, lang, aspect, duration, mode, stepIndex, stepReplies]);

  const handleCopy = async (text: string, key: string) => {
    const ok = await copyText(text);
    setCopied(ok ? key : null);
    if (!ok) showToast(tr("Copy failed. Select the text and copy it by hand.", "Gagal menyalin. Pilih teksnya lalu salin manual."));
    else window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
  };

  const applyReply = async (payload: { reply?: string; intent?: unknown }) => {
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const res = await studioPostJson<ApplyResponse>("/__studio/api/intent/apply", {
        ...payload,
        idea: idea.trim(),
        lang,
        aspect,
        duration,
        ...(target === "current" && activeSlug ? { slug: activeSlug } : {}),
      });
      setReport(res.intake);
      if (!res.ok || !res.slug) {
        setError(tr("The reply could not be used yet. Copy the fix prompt below and send it to the same AI.", "Balasan belum bisa dipakai. Salin prompt perbaikan di bawah dan kirim ke AI yang sama."));
        return;
      }
      setWarnings(res.warnings ?? []);
      await loadState(res.slug);
      showToast(tr(`Film "${res.slug}" is ready.`, `Film "${res.slug}" siap.`));
      onBuilt?.(res.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleBuildFromPaste = () => {
    if (mode === "express") {
      if (!reply.trim()) return;
      void applyReply({ reply });
      return;
    }
    const parts = stepReplies.map(parseLoose).filter((p) => p !== null);
    if (parts.length === 0) return;
    void applyReply({ intent: mergeIntentParts(parts) });
  };

  const connection = (): AiConnection => ({
    provider,
    apiKey,
    model,
    ...(provider === "openai_compatible" ? { baseUrl } : {}),
  });

  const handleLoadModels = async () => {
    setError(null);
    try {
      const list = await listAiModels({ provider, apiKey, ...(provider === "openai_compatible" ? { baseUrl } : {}) });
      setModels(list);
      if (list.length > 0 && !list.some((m) => m.id === model)) setModel(list[0]!.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGenerate = async () => {
    if (!promptOpts.idea) return;
    saveAiConnection(connection(), remember);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setError(null);
    setReport(null);
    setWarnings([]);
    try {
      const result = await generateFilmIntentWithApi(connection(), {
        ...promptOpts,
        mode,
        signal: ctrl.signal,
        onProgress: setProgress,
      });
      setReport({
        source: result.intake.source,
        fixes: result.intake.fixes,
        ambiguities: result.intake.ambiguities,
        errors: result.intake.errors,
        needsRepair: result.intake.needsRepair,
        repairPrompt: result.intake.repairPrompt,
      });
      if (!result.intake.ok || !result.intake.intent) {
        setError(tr("The AI answer could not be used. Try again, another model, or Step-by-step mode.", "Jawaban AI belum bisa dipakai. Coba lagi, ganti model, atau pakai mode Bertahap."));
        setBusy(false);
        return;
      }
      setBusy(false);
      await applyReply({ intent: result.intake.intent });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  };

  const durationOptions = [
    { value: "test8s" as const, label: tr("8 s test", "Tes 8 dtk") },
    { value: "short15s" as const, label: tr("15 s short", "Pendek 15 dtk") },
    { value: "standard" as const, label: tr("30–45 s", "30–45 dtk") },
    { value: "full60s" as const, label: tr("60 s full story", "Cerita 60 dtk") },
  ];

  const progressText = (() => {
    if (!progress) return "";
    if (progress.phase === "repairing") return tr("Asking the AI to fix its answer…", "Meminta AI memperbaiki jawabannya…");
    if (progress.phase === "asking") {
      return progress.total > 1
        ? tr(`Asking the AI (step ${progress.index} of ${progress.total})…`, `Bertanya ke AI (langkah ${progress.index} dari ${progress.total})…`)
        : tr("Asking the AI…", "Bertanya ke AI…");
    }
    return "";
  })();

  const stepLabel = (s: IntentStepId) =>
    s === "story" ? tr("Story & beats", "Cerita & beat") : s === "world" ? tr("World & look", "Dunia & suasana") : tr("Cast & props", "Tokoh & properti");

  const agentIdea = (idea.trim() || tr("your idea", "ide kamu")).replace(/"/g, "'");

  const desk = DESK_COPY[locale];
  const plain = { display: "inline-flex", gap: 6, alignItems: "center" } as const;

  return (
    <>
      <section className="ms-desk-card" id="desk-step-idea" data-testid="desk-step-idea" aria-labelledby="desk-step-idea-title">
        <DeskStepHead
          n={1}
          stepOf={desk.stepOf(1)}
          title={desk.steps[0]!.title}
          titleId="desk-step-idea-title"
          icon={<Lightbulb size={17} aria-hidden="true" />}
          done={builtSlug ? desk.done : null}
        />
        <Textarea
          label={tr("What is the film about?", "Filmnya tentang apa?")}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder={tr("e.g. Why does ice float on water?", "Mis. Kenapa es bisa mengapung di air?")}
          testId="itf-idea"
        />
        <div className="ms-desk-row">
          <div className="ms-field">
            <span className="ms-label">{tr("Language", "Bahasa")}</span>
            <Segmented
              ariaLabel={tr("Film language", "Bahasa film")}
              value={lang}
              onChange={setLang}
              options={[
                { value: "en", label: "EN", ariaLabel: "English" },
                { value: "id", label: "ID", ariaLabel: "Bahasa Indonesia" },
              ]}
              testIdPrefix="itf-lang"
            />
          </div>
          <div className="ms-field">
            <span className="ms-label">{tr("Frame", "Bingkai")}</span>
            <Segmented
              ariaLabel={tr("Aspect ratio", "Rasio")}
              value={aspect}
              onChange={setAspect}
              options={[
                { value: "16:9", label: "16:9", ariaLabel: tr("16:9 landscape", "16:9 mendatar") },
                { value: "9:16", label: "9:16", ariaLabel: tr("9:16 portrait", "9:16 tegak") },
                { value: "1:1", label: "1:1", ariaLabel: tr("1:1 square", "1:1 persegi") },
              ]}
              testIdPrefix="itf-aspect"
            />
          </div>
          <div className="ms-field" style={{ minWidth: 150 }}>
            <span className="ms-label">{tr("Length", "Durasi")}</span>
            <Select ariaLabel={tr("Film length", "Durasi film")} value={duration} onChange={setDuration} options={durationOptions} compact testId="itf-duration" />
          </div>
        </div>
      </section>

      <section className="ms-desk-card" id="desk-step-plan" data-testid="desk-step-plan" aria-labelledby="desk-step-plan-title">
        <DeskStepHead
          n={2}
          stepOf={desk.stepOf(2)}
          title={desk.steps[1]!.title}
          titleId="desk-step-plan-title"
          icon={<Wand2 size={17} aria-hidden="true" />}
          done={builtSlug ? desk.done : null}
        />
        <p>
          {tr(
            "Any AI writes the plan: story, world and cast. Mehan Studio checks it, fixes what it can and builds the film.",
            "AI mana pun menulis rencananya: cerita, dunia, dan tokoh. Mehan Studio memeriksanya, memperbaiki yang bisa, lalu membangun filmnya.",
          )}
        </p>
        <div className="ms-desk-row">
          <div className="ms-field">
            <span className="ms-label">{tr("Which AI", "AI yang dipakai")}</span>
            <Segmented
              ariaLabel={tr("AI path", "Jalur AI")}
              value={path}
              onChange={(p) => {
                setPath(p);
                setReport(null);
                setError(null);
                setWarnings([]);
              }}
              options={[
                { value: "copy", label: <span style={plain}><Copy size={13} aria-hidden="true" />{tr("Any chat AI", "AI chat apa pun")}</span>, ariaLabel: tr("Copy the prompt to any chat AI", "Salin prompt ke AI chat apa pun") },
                { value: "api", label: <span style={plain}><KeyRound size={13} aria-hidden="true" />{tr("My API key", "API key saya")}</span>, ariaLabel: tr("Use my API key", "Pakai API key saya") },
                { value: "agent", label: <span style={plain}><Bot size={13} aria-hidden="true" />{tr("AI agent", "AI agent")}</span>, ariaLabel: tr("Use an AI agent", "Pakai AI agent") },
              ]}
              testIdPrefix="itf-path"
            />
          </div>
          {path !== "agent" && (
            <div className="ms-field">
              <span className="ms-label">{tr("How the AI answers", "Cara AI menjawab")}</span>
              <Segmented
                ariaLabel={tr("Prompt mode", "Mode prompt")}
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setStepIndex(0);
                }}
                options={[
                  { value: "express", label: tr("Express", "Ekspres"), ariaLabel: tr("Express: one prompt for the whole plan", "Ekspres: satu prompt untuk seluruh rencana") },
                  { value: "step", label: tr("Step by step", "Bertahap"), ariaLabel: tr("Step by step: three short prompts", "Bertahap: tiga prompt pendek") },
                ]}
                testIdPrefix="itf-mode"
              />
            </div>
          )}
        </div>

        {path === "copy" && (
          <div className="ms-field" style={{ gap: 12 }} data-testid="itf-copy">
            {mode === "step" && (
              <Segmented
                ariaLabel={tr("Step", "Langkah")}
                value={INTENT_STEPS[stepIndex]!}
                onChange={(st) => setStepIndex(INTENT_STEPS.indexOf(st))}
                options={INTENT_STEPS.map((st, i) => ({
                  value: st,
                  label: `${i + 1}. ${stepLabel(st)}${stepReplies[i]?.trim() ? " ✓" : ""}`,
                }))}
                testIdPrefix="itf-step"
              />
            )}
            <div className="ms-desk-actions">
              <Button variant="primary" size="sm" disabled={!currentPrompt} onClick={() => void handleCopy(currentPrompt, "prompt")} data-testid="itf-copy-prompt">
                {copied === "prompt" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                <span>
                  {copied === "prompt"
                    ? tr("Copied", "Tersalin")
                    : mode === "step"
                      ? tr(`Copy prompt ${stepIndex + 1} of 3`, `Salin prompt ${stepIndex + 1} dari 3`)
                      : tr("Copy prompt", "Salin prompt")}
                </span>
              </Button>
              <span className="ms-help">
                {currentPrompt
                  ? tr(
                      `Paste it into ChatGPT, Claude, Gemini, DeepSeek… (~${Math.ceil(currentPrompt.length / 4)} tokens)`,
                      `Tempel ke ChatGPT, Claude, Gemini, DeepSeek… (~${Math.ceil(currentPrompt.length / 4)} token)`,
                    )
                  : tr("Write the idea in step 1 first.", "Tulis idenya di langkah 1 dulu.")}
              </span>
            </div>
            {mode === "express" ? (
              <Textarea
                label={tr("AI answer", "Jawaban AI")}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={6}
                mono
                placeholder={tr("Paste the whole answer here, text around the JSON is fine.", "Tempel seluruh jawabannya di sini, teks di sekitar JSON tidak masalah.")}
                testId="itf-reply"
              />
            ) : (
              <Textarea
                label={tr(`Answer to step ${stepIndex + 1}`, `Jawaban langkah ${stepIndex + 1}`)}
                value={stepReplies[stepIndex] ?? ""}
                onChange={(e) => {
                  const next = [...stepReplies];
                  next[stepIndex] = e.target.value;
                  setStepReplies(next);
                }}
                rows={6}
                mono
                placeholder={tr("Paste the answer, then go to the next step.", "Tempel jawabannya, lalu lanjut ke langkah berikutnya.")}
                testId="itf-step-reply"
              />
            )}
            <div className="ms-desk-actions">
              {mode === "step" && stepIndex < INTENT_STEPS.length - 1 && (
                <Button variant="secondary" size="sm" disabled={!stepReplies[stepIndex]?.trim()} onClick={() => setStepIndex(stepIndex + 1)}>
                  <span>{tr("Next step", "Langkah berikutnya")}</span>
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                disabled={busy || (mode === "express" ? !reply.trim() : !stepReplies.some((r) => r.trim()))}
                onClick={handleBuildFromPaste}
                data-testid="itf-build"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{busy ? tr("Building…", "Membangun…") : tr("Build film", "Bangun film")}</span>
              </Button>
            </div>
          </div>
        )}

        {path === "api" && (
          <div className="ms-field" style={{ gap: 12 }} data-testid="itf-api">
            <div className="ms-desk-row">
              <div className="ms-field" style={{ minWidth: 180 }}>
                <span className="ms-label">{tr("Provider", "Penyedia")}</span>
                <Select
                  ariaLabel={tr("AI provider", "Penyedia AI")}
                  value={provider}
                  onChange={(p) => {
                    setProvider(p);
                    setModels([]);
                    setModel(AI_PROVIDERS.find((x) => x.id === p)!.defaultModel);
                  }}
                  options={AI_PROVIDERS.map((p) => ({ value: p.id, label: p.label, description: p.note }))}
                  compact
                  testId="itf-provider"
                />
              </div>
              <div className="ms-field" style={{ flex: "1 1 220px" }}>
                <TextField
                  label={tr("API key", "API key")}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={provider === "openai_compatible" ? tr("Optional for a local model", "Opsional untuk model lokal") : ""}
                  helpText={providerInfo.keyUrl ? tr(`Free key: ${providerInfo.keyUrl}`, `Key gratis: ${providerInfo.keyUrl}`) : undefined}
                  testId="itf-key"
                />
              </div>
            </div>
            {provider === "openai_compatible" && (
              <TextField
                label={tr("Server address", "Alamat server")}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.groq.com/openai/v1"
                testId="itf-base-url"
              />
            )}
            <div className="ms-desk-row">
              <div className="ms-field" style={{ flex: "1 1 240px" }}>
                {models.length > 0 ? (
                  <>
                    <span className="ms-label">{tr("Model", "Model")}</span>
                    <Select
                      ariaLabel={tr("Model", "Model")}
                      value={model}
                      onChange={setModel}
                      options={models.slice(0, 80).map((m) => ({ value: m.id, label: m.free ? `${m.label} · free` : m.label }))}
                      compact
                      testId="itf-model"
                    />
                  </>
                ) : (
                  <TextField label={tr("Model", "Model")} value={model} onChange={(e) => setModel(e.target.value)} testId="itf-model-text" />
                )}
              </div>
              <Button variant="secondary" size="sm" disabled={!apiKey && provider !== "openai_compatible"} onClick={() => void handleLoadModels()}>
                <span>{tr("Load models", "Muat model")}</span>
              </Button>
            </div>
            <div className="ms-desk-actions">
              <label className="ms-desk-actions" style={{ gap: 8, color: "var(--mds-ink)", fontSize: 12.5 }}>
                <Switch checked={remember} onChange={setRemember} ariaLabel={tr("Remember the key on this device", "Ingat key di perangkat ini")} testId="itf-remember" />
                {tr("Remember on this device", "Ingat di perangkat ini")}
              </label>
              {saved?.apiKey && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    forgetAiKey();
                    setApiKey("");
                    showToast(tr("Key removed from this device.", "Key dihapus dari perangkat ini."));
                  }}
                >
                  <span>{tr(`Forget key ${maskKey(saved.apiKey)}`, `Hapus key ${maskKey(saved.apiKey)}`)}</span>
                </Button>
              )}
            </div>
            <p className="ms-help">
              {tr(
                "Your key stays in this browser only. It is sent straight to the provider, never to Mehan Studio, and never saved in project files.",
                "Key kamu hanya tersimpan di browser ini. Key dikirim langsung ke penyedia, tidak pernah ke Mehan Studio, dan tidak pernah ikut tersimpan di file proyek.",
              )}
            </p>
            <div className="ms-desk-actions">
              <Button variant="primary" size="sm" disabled={busy || !idea.trim() || !model.trim()} onClick={() => void handleGenerate()} data-testid="itf-generate">
                <Sparkles size={13} aria-hidden="true" />
                <span>{tr("Write plan & build film", "Tulis rencana & bangun film")}</span>
              </Button>
              {progress && progress.phase !== "done" && (
                <>
                  <span role="status" className="ms-help">
                    {progressText}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                    <Square size={12} aria-hidden="true" />
                    <span>{tr("Stop", "Berhenti")}</span>
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {path === "agent" && (
          <div className="ms-field" style={{ gap: 10 }} data-testid="itf-agent">
            <p>
              {isStaticWebStudioMode
                ? tr(
                    "Agents work on the local studio (pnpm dev) where they can write files. On this web version, use Any chat AI or My API key.",
                    "Agent bekerja di studio lokal (pnpm dev) yang bisa menulis file. Di versi web ini, pakai AI chat apa pun atau API key saya.",
                  )
                : tr(
                    "Ask your agent (Claude Code, Codex, Gemini CLI…) to run these in the workspace, or to use the MCP tools film_intent_prompt and apply_film_intent.",
                    "Minta agent kamu (Claude Code, Codex, Gemini CLI…) menjalankan perintah ini di workspace, atau memakai tool MCP film_intent_prompt dan apply_film_intent.",
                  )}
            </p>
            {[
              `pnpm mstudio intent prompt "${agentIdea}" --lang ${lang} --aspect ${aspect} --duration ${duration}`,
              `pnpm mstudio intent apply reply.json${target === "current" && activeSlug ? ` --slug ${activeSlug}` : ""}`,
            ].map((cmd, i) => (
              <div key={cmd} className="ms-desk-actions" style={{ flexWrap: "nowrap" }}>
                {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable command must be reachable by keyboard */}
                <code className="ms-desk-code" tabIndex={0}>
                  {cmd}
                </code>
                <Button variant="secondary" size="sm" aria-label={tr("Copy command", "Salin perintah")} onClick={() => void handleCopy(cmd, `cmd${i}`)}>
                  {copied === `cmd${i}` ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                </Button>
              </div>
            ))}
          </div>
        )}

        {activeSlug && path !== "agent" && (
          <div className="ms-field">
            <span className="ms-label">{tr("Result goes to", "Hasilnya masuk ke")}</span>
            <Segmented
              ariaLabel={tr("Where to put the film", "Tujuan film")}
              value={target}
              onChange={setTarget}
              options={[
                { value: "new", label: tr("A new film", "Film baru") },
                { value: "current", label: tr("This film", "Film ini"), ariaLabel: tr(`Replace "${activeSlug}" (undo-able)`, `Ganti "${activeSlug}" (bisa di-undo)`) },
              ]}
              testIdPrefix="itf-target"
            />
            {target === "current" && (
              <span className="ms-help">{tr(`Replaces "${activeSlug}". You can undo it.`, `Mengganti "${activeSlug}". Bisa di-undo.`)}</span>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="ms-desk-callout" data-testid="itf-error">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {report && (
          <div className="ms-field" style={{ gap: 8 }} data-testid="itf-report">
            {report.errors.length === 0 && !error && (
              <p style={{ color: "var(--mds-ink)" }}>
                <Check size={13} aria-hidden="true" style={{ verticalAlign: "-2px", color: "var(--mds-success)" }} />{" "}
                {report.source === "story_brief_v1"
                  ? tr("Read an older Story Brief and upgraded it.", "Membaca Story Brief lama dan memperbaruinya.")
                  : tr("Plan accepted.", "Rencana diterima.")}
                {warnings.length > 0 ? ` ${warnings.join(" ")}` : ""}
              </p>
            )}
            {report.ambiguities.length > 0 && (
              <p style={{ color: "var(--mds-ink)" }}>
                {tr("Missing from the answer: ", "Belum ada di jawaban: ")}
                {report.ambiguities.join("; ")}.
              </p>
            )}
            {report.errors.length > 0 && (
              <ul className="ms-desk-text" style={{ paddingLeft: 18, color: "var(--mds-ink)" }}>
                {report.errors.slice(0, 8).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
            {report.fixes.length > 0 && (
              <Collapsible title={tr("Fixed automatically", "Diperbaiki otomatis")} badge={<span className="ms-badge">{report.fixes.length}</span>} testId="itf-fixes">
                <ul className="ms-desk-text" style={{ paddingLeft: 18, fontSize: 12 }}>
                  {report.fixes.slice(0, 60).map((f, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixes may repeat the same text at different paths
                    <li key={i}>
                      <code className="ms-mono" style={{ fontSize: 11 }}>{f.path}</code> — {f.message}
                    </li>
                  ))}
                </ul>
              </Collapsible>
            )}
            {report.repairPrompt && (
              <div className="ms-desk-actions">
                <Button variant="secondary" size="sm" onClick={() => void handleCopy(report.repairPrompt!, "repair")} data-testid="itf-copy-repair">
                  {copied === "repair" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  <span>{copied === "repair" ? tr("Copied", "Tersalin") : tr("Copy fix prompt", "Salin prompt perbaikan")}</span>
                </Button>
                <span className="ms-help">{tr("Send it to the same AI, then paste the new answer above.", "Kirim ke AI yang sama, lalu tempel jawaban barunya di atas.")}</span>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
