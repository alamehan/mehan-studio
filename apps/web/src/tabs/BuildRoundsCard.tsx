import { assessReadiness, buildRoundPrompt, type FilmReadiness, mergeRoundReply, storedIntentOf } from "@mehan-studio/pipeline/browser";
import type { FilmIntentV3, SceneDocumentV1 } from "@mehan-studio/schema";
import { Button, Collapsible, Select, Textarea } from "@mehan-studio/ui";
import { AlertTriangle, CheckCircle2, Copy, Hammer, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DESK_COPY } from "../i18n/deskCopy.js";
import { studioGetJson, studioPostJson } from "../security/studioRpcClient.js";
import { characterLibrary, mainCharacterRequest, useFilmSetup } from "../settings/filmSetup.js";
import { useSettingsStore } from "../settings/studioSettings.js";
import { useStudioStore } from "../store/studioStore.js";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface ApplyResponse {
  ok: boolean;
  slug?: string;
  report?: { standIns?: string[] };
  intake?: { errors?: string[] };
}

/**
 * Build before shooting: how ready the world and its things are, and the next round for any AI.
 * Simple on the surface (one meter, one line, two buttons); the things and areas on demand.
 */
export function BuildRoundsCard(props: {
  slug: string;
  scene: SceneDocumentV1;
  baseSha256: string | null;
  standIns: readonly string[];
  onApplied: () => void;
  onShoot: () => void;
}) {
  const { slug, scene, baseSha256, standIns, onApplied, onShoot } = props;
  const locale = useStudioStore((s) => s.locale);
  const loadState = useStudioStore((s) => s.loadState);
  const showToast = useStudioStore((s) => s.showToast);
  const bank = useStudioStore((s) => s.localAssetBank);
  const setup = useFilmSetup((s) => s.setup);
  const round = useSettingsStore((s) => s.filmMeta[slug]?.buildRound ?? 0);
  const setFilmMeta = useSettingsStore((s) => s.setFilmMeta);
  const copy = DESK_COPY[locale].build;

  const [intent, setIntent] = useState<FilmIntentV3 | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [focus, setFocus] = useState("weakest");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);

  // The film's own intent: what the rounds improve (re-read after every rebuild).
  useEffect(() => {
    let live = true;
    setLoaded(false);
    void studioGetJson<{ filmIntent?: unknown }>(`/__studio/api/pipeline/state?slug=${encodeURIComponent(slug)}`)
      .then((res) => live && setIntent(storedIntentOf(res.filmIntent)))
      .catch(() => live && setIntent(null))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [slug, baseSha256]);

  const readiness: FilmReadiness | null = useMemo(() => (intent ? assessReadiness({ intent, scene, standIns }) : null), [intent, scene, standIns]);

  const copyPrompt = useCallback(async () => {
    if (!intent || !readiness) return;
    const text = buildRoundPrompt({ intent, readiness, round: round + 1, styleId: scene.styleId, ...(focus !== "weakest" ? { focusAreaId: focus } : {}) });
    showToast((await copyText(text)) ? copy.promptCopied : locale === "id" ? "Gagal menyalin." : "Copy failed.");
  }, [intent, readiness, round, scene.styleId, focus, showToast, copy.promptCopied, locale]);

  const apply = useCallback(async () => {
    if (!intent || !reply.trim()) return;
    const merged = mergeRoundReply(intent, reply);
    setProblems(merged.problems);
    setDone(null);
    if (!merged.ok || !merged.intent) return;
    setBusy(true);
    try {
      const lang = merged.intent.lang;
      const res = await studioPostJson<ApplyResponse>("/__studio/api/intent/apply", {
        intent: merged.intent,
        slug,
        lang,
        aspect: merged.intent.aspect,
        duration: merged.intent.duration,
        styleId: scene.styleId,
        mainCharacter: mainCharacterRequest(setup, characterLibrary(bank)),
        ...(scene.music?.stemPackId ? { musicPackId: scene.music.stemPackId } : {}),
        ...(scene.music?.autoSfx === false ? { autoSfx: false } : {}),
        ...(scene.narratorVoiceId ? { narratorVoiceId: scene.narratorVoiceId } : {}),
      });
      if (!res.ok) {
        setProblems((p) => [...p, ...(res.intake?.errors ?? ["The film could not be rebuilt."])]);
        return;
      }
      setFilmMeta(slug, { standIns: res.report?.standIns ?? [], buildRound: round + 1, lock: undefined });
      await loadState(slug);
      setReply("");
      setDone(copy.applied(merged.updated.length, merged.added.length));
      onApplied();
    } catch (err) {
      setProblems((p) => [...p, err instanceof Error ? err.message : String(err)]);
    } finally {
      setBusy(false);
    }
  }, [intent, reply, slug, scene, setup, bank, round, setFilmMeta, loadState, copy, onApplied]);

  if (!loaded) return <div className="ms-desk-empty">{copy.loading}</div>;
  if (!intent || !readiness) return null;

  const weak = readiness.counts.look_alike + readiness.counts.stand_in + readiness.counts.failed;
  const filled = readiness.areas.filter((a) => a.filled).length;
  const focusOptions = [{ value: "weakest", label: copy.focusWeakest }, ...readiness.areas.map((a) => ({ value: a.id, label: copy.areaLine(a.place, a.things, a.target) }))];

  return (
    <div className="mh-field" style={{ gap: 10 }} data-testid="desk-build">
      <div className="ms-desk-actions" style={{ justifyContent: "space-between" }}>
        <span className="mh-label">{copy.title}</span>
        <span className={`mh-badge ${readiness.ready ? "mh-badge-success" : "mh-badge-warning"}`} data-testid="desk-build-status">
          {readiness.ready ? <CheckCircle2 size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}
          {readiness.ready ? copy.ready : copy.notReady}
        </span>
      </div>
      <div className="mh-progress" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={readiness.score} aria-label={copy.scoreLabel(readiness.score)} data-testid="desk-build-meter">
        <div className="mh-progress-fill" style={{ width: `${readiness.score}%` }} />
      </div>
      <p className="ms-desk-text" style={{ margin: 0 }} data-testid="desk-build-summary">
        {copy.scoreLabel(readiness.score)} · {copy.summary(readiness.counts.exact, readiness.counts.model, weak, filled, readiness.areas.length)}
      </p>
      {readiness.blockers.length > 0 ? (
        <p className="mh-muted ms-wrap-text" style={{ margin: 0 }} data-testid="desk-build-blockers">
          {copy.blockers(readiness.blockers.slice(0, 6).join(", "))}
        </p>
      ) : null}

      <div className="ms-desk-actions">
        <Button variant={readiness.ready ? "secondary" : "primary"} size="sm" onClick={() => void copyPrompt()} data-testid="desk-build-copy">
          <Copy size={12} aria-hidden="true" />
          <span>{copy.copyPrompt(round + 1)}</span>
        </Button>
        <Button variant={readiness.ready ? "primary" : "ghost"} size="sm" onClick={onShoot} data-testid="desk-build-shoot">
          <Hammer size={12} aria-hidden="true" />
          <span>{readiness.ready ? copy.shoot : copy.shootAnyway}</span>
        </Button>
      </div>

      <Textarea
        label={copy.pasteLabel}
        placeholder={copy.pastePlaceholder}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        rows={3}
        mono
        testId="desk-build-reply"
      />
      <div className="ms-desk-actions">
        <Button variant="secondary" size="sm" disabled={busy || !reply.trim()} onClick={() => void apply()} data-testid="desk-build-apply">
          <Wand2 size={12} aria-hidden="true" />
          <span>{busy ? copy.applying : copy.apply}</span>
        </Button>
        {done ? (
          <span className="mh-muted" data-testid="desk-build-done">
            {done}
          </span>
        ) : null}
      </div>
      {problems.length > 0 ? (
        <div className="ms-desk-callout" role="alert" data-testid="desk-build-problems">
          {problems.map((p) => (
            <span key={p}>{p}</span>
          ))}
        </div>
      ) : null}

      <Collapsible title={copy.details} testId="desk-build-details">
        <div className="mh-field" style={{ gap: 10 }}>
          <Select options={focusOptions} value={focus} onChange={setFocus} ariaLabel={copy.focus} testId="desk-build-focus" />
          <p className="mh-muted" style={{ margin: 0 }}>
            {copy.help}
          </p>
          <div className="mh-table-wrap">
            <table className="mh-table" data-testid="desk-build-things">
              <thead>
                <tr>
                  <th>{copy.colThing}</th>
                  <th>{copy.colArea}</th>
                  <th>{copy.colStatus}</th>
                </tr>
              </thead>
              <tbody>
                {readiness.things.map((t) => (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td>{t.location ?? "–"}</td>
                    <td>
                      <span className={`mh-badge ${t.status === "exact" || t.status === "model" ? "mh-badge-success" : t.status === "look_alike" ? "mh-badge-warning" : "mh-badge-danger"}`}>{copy.status[t.status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mh-muted" style={{ margin: 0, paddingLeft: 18 }} data-testid="desk-build-areas">
            {readiness.areas.map((a) => (
              <li key={a.id}>{copy.areaLine(a.place, a.things, a.target)}</li>
            ))}
          </ul>
        </div>
      </Collapsible>
    </div>
  );
}
