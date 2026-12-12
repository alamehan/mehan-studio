import { buildContextualStagePrompt } from "@mehan-studio/pipeline/browser";
import { Button, Collapsible, Segmented, Switch } from "@mehan-studio/ui";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  FileDown,
  FileText,
  Film,
  Globe2,
  Image as ImageIcon,
  Layers,
  Lock,
  Play,
  RefreshCw,
  Sparkles,
  Unlock,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { downloadBlob } from "../export/BrowserMp4Exporter.js";
import { DESK_COPY, type DeskStepId } from "../i18n/deskCopy.js";
import { useSettingsStore } from "../settings/studioSettings.js";
import { downloadProjectFile } from "../storage/projectFileActions.js";
import { useStudioStore } from "../store/studioStore.js";
import { renderCoverPng } from "./coverImage.js";
import { DeskSetupCard } from "./DeskSetupCard.js";
import { DeskStepHead } from "./deskParts.js";
import { IdeaToFilmPanel } from "./IdeaToFilmPanel.js";
import { PipelineStagesPanel } from "./PipelineTab.js";
import { buildAssetPrompt, buildSrt, buildVtt, downloadText, narrationOf, qualityScore } from "./resultFiles.js";
import { formatHumanEpisodeName } from "./StudioTab.js";
import { useShotStills } from "./useShotStills.js";
import { VoiceStatusLine } from "./VoiceStatusLine.js";

const STEP_ORDER: readonly DeskStepId[] = ["setup", "story", "preproduction", "production", "result"];

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The Director's Desk: five steps from an idea to a finished film, on one page that reads top to
 * bottom on a phone and a desktop alike. Production renders only an approved plan: the scene hash
 * at approval must still match, so any later change asks for approval again.
 */
export function DirectorsDesk({ onOpenInfo }: { onOpenInfo?: () => void }) {
  const locale = useStudioStore((s) => s.locale);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const baseSha256 = useStudioStore((s) => s.baseSha256);
  const lintSummary = useStudioStore((s) => s.lintSummary);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const cancelMp4Export = useStudioStore((s) => s.cancelMp4Export);
  const exportFps = useStudioStore((s) => s.exportFps);
  const setExportFps = useStudioStore((s) => s.setExportFps);
  const lastExport = useStudioStore((s) => s.lastExport);
  const builtSlug = useStudioStore((s) => s.deskBuiltSlug);
  const setBuiltSlug = useStudioStore((s) => s.setDeskBuiltSlug);
  const exportedSlug = useStudioStore((s) => s.deskExportedSlug);
  const setExportedSlug = useStudioStore((s) => s.setDeskExportedSlug);
  const autopilot = useStudioStore((s) => s.autopilot);
  const setAutopilot = useStudioStore((s) => s.setAutopilot);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const showToast = useStudioStore((s) => s.showToast);
  const deskFocus = useStudioStore((s) => s.deskFocus);
  const setDeskFocus = useStudioStore((s) => s.setDeskFocus);
  const filmMeta = useSettingsStore((s) => (activeSlug ? s.filmMeta[activeSlug] : undefined));
  const setFilmMeta = useSettingsStore((s) => s.setFilmMeta);
  const copy = DESK_COPY[locale];
  const isId = locale === "id";

  const [current, setCurrent] = useState<DeskStepId>("setup");
  const [pendingAutopilot, setPendingAutopilot] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedStage, setAdvancedStage] = useState<"story" | "scene">("story");
  const [coverBusy, setCoverBusy] = useState(false);
  const { stills, rendering, total, render } = useShotStills(activeSlug || null, scene, wordMap);

  const goTo = useCallback((step: DeskStepId, focus = false) => {
    setCurrent(step);
    const el = document.getElementById(`desk-step-${step}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (focus) {
      const target = el?.querySelector<HTMLElement>("textarea, input, button:not([disabled])");
      target?.focus({ preventScroll: true });
    }
  }, []);

  // Front doors: New film lands on the Story step with the idea field focused; the Studio's JSON
  // hand-over lands on the scene stage file, ready to copy its prompt or paste a reply.
  useEffect(() => {
    if (!deskFocus) return;
    setDeskFocus(null);
    if (deskFocus === "stage-scene") {
      setAdvancedStage("scene");
      setAdvancedOpen(true);
      window.setTimeout(() => {
        const box = document.getElementById("desk-stage-files");
        box?.scrollIntoView({ behavior: "smooth", block: "start" });
        box?.querySelector<HTMLElement>("[data-testid='pipeline-paste-textarea']")?.focus({ preventScroll: true });
      }, 60);
      return;
    }
    window.setTimeout(() => goTo(deskFocus, true), 30);
  }, [deskFocus, setDeskFocus, goTo]);

  // Autopilot: once the new film is loaded, render its stills and open Pre-production.
  useEffect(() => {
    if (!pendingAutopilot || activeSlug !== pendingAutopilot || !scene || !wordMap) return;
    setPendingAutopilot(null);
    goTo("preproduction");
    void render().catch((err: unknown) => showToast(err instanceof Error ? err.message : String(err)));
  }, [pendingAutopilot, activeSlug, scene, wordMap, goTo, render, showToast]);

  const onBuilt = (slug: string) => {
    setBuiltSlug(slug);
    setExportedSlug(null);
    if (autopilot) setPendingAutopilot(slug);
    else goTo("preproduction");
  };

  const hasFilm = Boolean(activeSlug && scene && wordMap);
  const filmTitle = activeSlug ? formatHumanEpisodeName(activeSlug, locale, scene?.title) : "";
  const lock = filmMeta?.lock;
  const approved = Boolean(hasFilm && lock && lock.sceneSha256 === baseSha256);
  const changedSinceApproval = Boolean(hasFilm && lock && lock.sceneSha256 !== baseSha256);
  const exported = hasFilm && exportedSlug === activeSlug;
  const resultFile = lastExport && lastExport.slug === activeSlug ? lastExport : null;
  const standIns = filmMeta?.standIns ?? [];
  const doneSteps: Record<DeskStepId, boolean> = {
    setup: Boolean(builtSlug) || hasFilm,
    story: Boolean(builtSlug) || hasFilm,
    preproduction: approved,
    production: exported,
    result: exported && resultFile !== null,
  };

  const handleRenderStills = async () => {
    try {
      await render();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const approve = () => {
    if (!activeSlug || !baseSha256) return;
    setFilmMeta(activeSlug, { lock: { sceneSha256: baseSha256, atIso: new Date().toISOString() } });
    goTo("production");
  };

  // Only a finished download marks the step done; a failure or a cancel leaves it open.
  const handleExport = async () => {
    if (!approved) return;
    const slug = activeSlug;
    const outcome = await exportMp4InBrowser();
    if (outcome === "done") {
      setExportedSlug(slug);
      goTo("result");
    }
  };

  const playAnimatic = () => {
    setPlayheadSec(0);
    setActiveTab("studio");
    window.setTimeout(() => setIsPlaying(true), 400);
  };

  const copyAndToast = async (text: string, ok: string) => {
    showToast((await copyText(text)) ? ok : isId ? "Gagal menyalin." : "Copy failed.");
  };

  const copyRepair = async (keyframeId: string, label: string, timeSec: number) => {
    const prompt = buildContextualStagePrompt("qa", {
      episodeSlug: activeSlug,
      locale,
      targetShotId: keyframeId,
      shotCritiqueNote: `Refine camera framing/expression on ${keyframeId} (${label}) at ${timeSec.toFixed(1)}s`,
    });
    await copyAndToast(prompt, copy.review.repairCopied(keyframeId));
  };

  const saveCover = async () => {
    if (!scene || !wordMap) return;
    setCoverBusy(true);
    try {
      downloadBlob(await renderCoverPng(scene, wordMap), `${scene.episodeSlug}-cover.png`);
      showToast(copy.result.coverDone);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setCoverBusy(false);
    }
  };

  const downloadAgain = () => {
    if (!resultFile) return;
    if (resultFile.blob) {
      downloadBlob(resultFile.blob, resultFile.fileName);
      return;
    }
    if (resultFile.downloadUrl) {
      const a = document.createElement("a");
      a.href = resultFile.downloadUrl;
      a.download = resultFile.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  const aspectRatio = scene?.canvasFormat === "9:16" ? "9 / 16" : scene?.canvasFormat === "1:1" ? "1 / 1" : "16 / 9";
  const lockedWhen = lock ? new Date(lock.atIso).toLocaleString(isId ? "id-ID" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "";
  const score = qualityScore(lintSummary.errorCount, lintSummary.warnCount, standIns.length);
  const filmLang = scene?.episodeLang === "id" ? "id" : "en";
  const locations = scene ? Math.max(1, scene.scenes?.length ?? 1) : 0;

  return (
    <main className="ms-desk" data-testid="directors-desk" aria-labelledby="desk-title">
      <div className="ms-desk-inner">
        <header className="ms-desk-head">
          <h2 id="desk-title">{copy.title}</h2>
          <p>{copy.lede}</p>
        </header>

        <nav aria-label={copy.stepsNav}>
          <ol className="ms-desk-rail" data-testid="desk-rail">
            {copy.steps.map((st, i) => (
              <li key={st.id} style={{ minWidth: 0, display: "flex" }}>
                <button
                  type="button"
                  className={`ms-desk-rail-item ${doneSteps[st.id] ? "is-done" : ""}`}
                  style={{ flex: 1 }}
                  aria-current={current === st.id ? "step" : undefined}
                  onClick={() => goTo(st.id, true)}
                  data-testid={`desk-rail-${st.id}`}
                >
                  <span className="ms-desk-num" aria-hidden="true">
                    {doneSteps[st.id] ? <CheckCircle2 size={14} /> : i + 1}
                  </span>
                  <span className="ms-desk-rail-text">
                    <span className="ms-desk-rail-title">{st.title}</span>
                    <span className="ms-desk-rail-hint">{st.hint}</span>
                  </span>
                  {doneSteps[st.id] ? <span className="ms-visually-hidden">{` (${copy.done})`}</span> : null}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="ms-desk-actions" style={{ gap: 10 }}>
          <label className="ms-desk-actions" style={{ gap: 8, color: "var(--mds-ink)", font: "600 13px/1.3 var(--mds-font-ui)" }}>
            <Switch checked={autopilot} onChange={setAutopilot} ariaLabel={copy.autopilot} testId="desk-autopilot" />
            {copy.autopilot}
          </label>
          <span className="ms-help">{copy.autopilotHelp}</span>
        </div>

        <DeskSetupCard done={doneSteps.setup} />

        <IdeaToFilmPanel onBuilt={onBuilt} builtSlug={builtSlug} />

        <section className="ms-desk-card" id="desk-step-preproduction" data-testid="desk-step-preproduction" aria-labelledby="desk-step-preproduction-title">
          <DeskStepHead
            n={3}
            stepOf={copy.stepOf(3)}
            title={copy.steps[2]!.title}
            titleId="desk-step-preproduction-title"
            icon={<Camera size={17} aria-hidden="true" />}
            done={doneSteps.preproduction ? copy.done : null}
            aside={
              hasFilm ? (
                <span className={`ms-badge ${lintSummary.ok ? "is-success" : "is-warning"}`} data-testid="desk-gate-badge">
                  {lintSummary.ok ? <CheckCircle2 size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}
                  {lintSummary.ok ? copy.review.gateOk : copy.review.gateIssues(lintSummary.errorCount, lintSummary.warnCount)}
                </span>
              ) : null
            }
          />
          {hasFilm && scene ? (
            <>
              <div className="ms-field" style={{ gap: 6 }} data-testid="desk-pre-summary">
                <span className="ms-label">{copy.pre.summary}</span>
                <p data-testid="desk-film-line" style={{ margin: 0 }}>
                  {copy.review.filmLine(filmTitle, scene.beats.length, scene.cameraTrack.length, scene.canvasFormat)} ·{" "}
                  {copy.pre.locations(locations)} · {copy.pre.cast(scene.cast.length)}
                </p>
                {activeSlug ? <VoiceStatusLine slug={activeSlug} scene={scene} /> : null}
                <div className="ms-desk-actions">
                  <span className="ms-help" data-testid="desk-pre-standins">
                    {standIns.length > 0 ? copy.pre.standIns(standIns.join(", ")) : copy.pre.noStandIns}
                  </span>
                  {standIns.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void copyAndToast(buildAssetPrompt(standIns, scene.styleId, filmLang), copy.pre.assetPromptCopied)}
                      data-testid="desk-copy-asset-prompt"
                    >
                      <Copy size={12} aria-hidden="true" />
                      <span>{copy.pre.copyAssetPrompt}</span>
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="ms-desk-actions">
                <Button variant="secondary" size="sm" disabled={rendering} onClick={() => void handleRenderStills()} data-testid="pipeline-render-stills-btn">
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>{rendering ? copy.review.rendering(stills.length + 1 > total ? total : stills.length + 1, total) : copy.review.renderStills}</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={playAnimatic} data-testid="desk-play-animatic" title={copy.pre.animaticHelp}>
                  <Play size={13} aria-hidden="true" />
                  <span>{copy.pre.animatic}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab("studio")} data-testid="desk-open-studio">
                  <Clapperboard size={13} aria-hidden="true" />
                  <span>{copy.review.openStudio}</span>
                </Button>
              </div>
              {stills.length > 0 ? (
                <ul className="ms-desk-stills" data-testid="pipeline-shot-stills-grid" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {stills.map((shot, idx) => (
                    <li key={shot.keyframeId} style={{ minWidth: 0, display: "flex" }}>
                      <figure className="ms-desk-still" style={{ flex: 1 }}>
                        <img src={shot.dataUrl} alt={copy.review.shotAlt(idx + 1, shot.label)} style={{ aspectRatio }} />
                        <figcaption>
                          <span>
                            {idx + 1}. {shot.label}
                          </span>
                          <span className="ms-desk-still-meta ms-mono">{shot.timeSec.toFixed(1)} s</span>
                          <span className="ms-desk-actions" style={{ gap: 6 }}>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setPlayheadSec(shot.timeSec);
                                setActiveTab("studio");
                              }}
                            >
                              <span>{copy.review.jump}</span>
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => void copyRepair(shot.keyframeId, shot.label, shot.timeSec)}>
                              <Copy size={12} aria-hidden="true" />
                              <span>{copy.review.repair}</span>
                            </Button>
                          </span>
                        </figcaption>
                      </figure>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="ms-desk-empty">{copy.review.stillsEmpty}</div>
              )}
              <div className="ms-desk-callout" data-testid="desk-approval" style={{ display: "grid", gap: 8 }}>
                <div className="ms-desk-actions">
                  <span className={`ms-badge ${approved ? "is-success" : changedSinceApproval ? "is-warning" : ""}`} data-testid="desk-approval-status">
                    {approved ? <Lock size={12} aria-hidden="true" /> : changedSinceApproval ? <AlertTriangle size={12} aria-hidden="true" /> : null}
                    {approved ? copy.pre.approved(lockedWhen) : changedSinceApproval ? copy.pre.changedSinceApproval : copy.pre.notApproved}
                  </span>
                  {approved ? (
                    <Button variant="ghost" size="sm" onClick={() => activeSlug && setFilmMeta(activeSlug, { lock: undefined })} data-testid="desk-unlock">
                      <Unlock size={12} aria-hidden="true" />
                      <span>{copy.pre.unlock}</span>
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={approve} disabled={!baseSha256} data-testid="desk-approve-lock">
                      <Lock size={13} aria-hidden="true" />
                      <span>{copy.pre.approve}</span>
                    </Button>
                  )}
                </div>
                <span className="ms-help">{copy.pre.approveHelp}</span>
              </div>
            </>
          ) : (
            <div className="ms-desk-empty">{copy.noFilm}</div>
          )}
        </section>

        <section className="ms-desk-card" id="desk-step-production" data-testid="desk-step-production" aria-labelledby="desk-step-production-title">
          <DeskStepHead
            n={4}
            stepOf={copy.stepOf(4)}
            title={copy.steps[3]!.title}
            titleId="desk-step-production-title"
            icon={<Film size={17} aria-hidden="true" />}
            done={doneSteps.production ? copy.done : null}
          />
          {!hasFilm ? (
            <div className="ms-desk-empty">{copy.noFilm}</div>
          ) : !approved ? (
            <div className="ms-desk-actions" data-testid="desk-production-needs-approval">
              <span className="ms-help">{changedSinceApproval ? copy.pre.changedSinceApproval : copy.production.needsApproval}</span>
              <Button variant="secondary" size="sm" onClick={() => goTo("preproduction")}>
                <span>{copy.production.approveFirst}</span>
              </Button>
            </div>
          ) : (
            <div className="ms-field">
              <div className="ms-desk-actions">
                <Button variant="primary" size="sm" disabled={isExportingMp4} onClick={() => void handleExport()} data-testid="desk-export-mp4">
                  <Download size={13} aria-hidden="true" />
                  <span>{isExportingMp4 ? copy.export.exporting(exportProgressPct) : copy.export.final}</span>
                </Button>
                {isExportingMp4 ? (
                  <Button variant="ghost" size="sm" onClick={cancelMp4Export} data-testid="desk-export-cancel">
                    <X size={13} aria-hidden="true" />
                    <span>{copy.export.cancel}</span>
                  </Button>
                ) : (
                  <Segmented<"30" | "60">
                    ariaLabel={copy.export.fpsLabel}
                    value={String(exportFps) as "30" | "60"}
                    onChange={(v) => setExportFps(v === "60" ? 60 : 30)}
                    testIdPrefix="desk-export-fps"
                    options={[
                      { value: "30", label: "30 fps" },
                      { value: "60", label: "60 fps" },
                    ]}
                  />
                )}
              </div>
              <span className="ms-help">{copy.export.finalHelp}</span>
            </div>
          )}
        </section>

        <section className="ms-desk-card" id="desk-step-result" data-testid="desk-step-result" aria-labelledby="desk-step-result-title">
          <DeskStepHead
            n={5}
            stepOf={copy.stepOf(5)}
            title={copy.steps[4]!.title}
            titleId="desk-step-result-title"
            icon={<Sparkles size={17} aria-hidden="true" />}
            done={doneSteps.result ? copy.done : null}
          />
          {hasFilm && scene && wordMap ? (
            <div className="ms-field" style={{ gap: 14 }}>
              {resultFile ? (
                <div className="ms-desk-actions" data-testid="desk-result-ready">
                  <span className="ms-badge is-success">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    {copy.result.ready}
                  </span>
                  <span className="ms-help ms-mono">
                    {resultFile.fileName} · {(resultFile.byteLength / (1024 * 1024)).toFixed(1)} MB · {resultFile.fps} fps
                  </span>
                  {resultFile.blob || resultFile.downloadUrl ? (
                    <Button variant="secondary" size="sm" onClick={downloadAgain} data-testid="desk-result-download">
                      <Download size={13} aria-hidden="true" />
                      <span>{copy.result.downloadAgain}</span>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <span className="ms-help">{copy.result.empty}</span>
              )}
              <div className="ms-field" style={{ gap: 4 }}>
                <span className="ms-label">{copy.result.score}</span>
                <span data-testid="desk-result-score">{copy.result.scoreLine(score, lintSummary.errorCount, lintSummary.warnCount, standIns.length)}</span>
              </div>
              <div className="ms-desk-actions">
                <Button variant="secondary" size="sm" disabled={coverBusy} onClick={() => void saveCover()} data-testid="desk-result-cover">
                  <ImageIcon size={13} aria-hidden="true" />
                  <span>{copy.result.cover}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => downloadText(buildSrt(wordMap), `${scene.episodeSlug}.srt`, "application/x-subrip")}
                  data-testid="desk-result-srt"
                >
                  <FileText size={13} aria-hidden="true" />
                  <span>{copy.result.srt}</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => downloadText(buildVtt(wordMap), `${scene.episodeSlug}.vtt`, "text/vtt")} data-testid="desk-result-vtt">
                  <FileText size={13} aria-hidden="true" />
                  <span>{copy.result.vtt}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void copyAndToast(copy.result.titlePrompt(filmTitle, filmLang === "id" ? "Bahasa Indonesia" : "English", narrationOf(scene)), copy.result.titleIdeasCopied)}
                  data-testid="desk-result-title-ideas"
                >
                  <Copy size={12} aria-hidden="true" />
                  <span>{copy.result.titleIdeas}</span>
                </Button>
              </div>
              <div className="ms-field">
                <div className="ms-desk-actions">
                  <Button variant="secondary" size="sm" onClick={() => void downloadProjectFile(activeSlug, isId, showToast)} data-testid="desk-save-project">
                    <FileDown size={13} aria-hidden="true" />
                    <span>{copy.export.saveProject}</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onOpenInfo?.()} data-testid="desk-open-anywhere">
                    <Globe2 size={13} aria-hidden="true" />
                    <span>{copy.export.anywhere}</span>
                  </Button>
                </div>
                <span className="ms-help">{copy.export.saveProjectHelp}</span>
              </div>
            </div>
          ) : (
            <div className="ms-desk-empty">{copy.noFilm}</div>
          )}
        </section>

        <Collapsible
          title={copy.advanced}
          icon={<Layers size={14} aria-hidden="true" />}
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
          testId="desk-advanced"
        >
          <div className="ms-field" id="desk-stage-files" style={{ gap: 12 }}>
            <p className="ms-desk-text">{copy.advancedHelp}</p>
            <PipelineStagesPanel onGoToStep={(st) => goTo(st)} initialStage={advancedStage} />
          </div>
        </Collapsible>
      </div>
    </main>
  );
}

export { STEP_ORDER as DESK_STEP_ORDER };
