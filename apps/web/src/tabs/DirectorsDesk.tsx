import { buildContextualStagePrompt } from "@mehan-studio/pipeline/browser";
import { Button, Collapsible, Segmented, Switch } from "@mehan-studio/ui";
import { AlertTriangle, Camera, CheckCircle2, Clapperboard, Copy, Download, FileDown, Globe2, Layers, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { DESK_COPY, type DeskStepId } from "../i18n/deskCopy.js";
import { downloadProjectFile } from "../storage/projectFileActions.js";
import { useStudioStore } from "../store/studioStore.js";
import { DeskStepHead } from "./deskParts.js";
import { IdeaToFilmPanel } from "./IdeaToFilmPanel.js";
import { PipelineStagesPanel } from "./PipelineTab.js";
import { formatHumanEpisodeName } from "./StudioTab.js";
import { useShotStills } from "./useShotStills.js";

const STEP_ORDER: readonly DeskStepId[] = ["idea", "plan", "review", "export"];

/**
 * The Director's Desk: the one place a film starts and finishes. Four human steps (Idea, Plan
 * with AI, Review, Export) on one page that reads top to bottom on a phone and a desktop alike;
 * the six stage files stay one fold away for agents and power users.
 */
export function DirectorsDesk({ onOpenInfo }: { onOpenInfo?: () => void }) {
  const locale = useStudioStore((s) => s.locale);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const lintSummary = useStudioStore((s) => s.lintSummary);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const cancelMp4Export = useStudioStore((s) => s.cancelMp4Export);
  const exportFps = useStudioStore((s) => s.exportFps);
  const setExportFps = useStudioStore((s) => s.setExportFps);
  const builtSlug = useStudioStore((s) => s.deskBuiltSlug);
  const setBuiltSlug = useStudioStore((s) => s.setDeskBuiltSlug);
  const exportedSlug = useStudioStore((s) => s.deskExportedSlug);
  const setExportedSlug = useStudioStore((s) => s.setDeskExportedSlug);
  const autopilot = useStudioStore((s) => s.autopilot);
  const setAutopilot = useStudioStore((s) => s.setAutopilot);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const showToast = useStudioStore((s) => s.showToast);
  const deskFocus = useStudioStore((s) => s.deskFocus);
  const setDeskFocus = useStudioStore((s) => s.setDeskFocus);
  const copy = DESK_COPY[locale];
  const isId = locale === "id";

  const [current, setCurrent] = useState<DeskStepId>("idea");
  const [pendingAutopilot, setPendingAutopilot] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedStage, setAdvancedStage] = useState<"story" | "scene">("story");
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

  // Front doors: New Film lands on step 1 with the idea field focused; the Studio's JSON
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

  // Autopilot: once the new film is loaded, render its stills and open Review.
  useEffect(() => {
    if (!pendingAutopilot || activeSlug !== pendingAutopilot || !scene || !wordMap) return;
    setPendingAutopilot(null);
    goTo("review");
    void render().catch((err: unknown) => showToast(err instanceof Error ? err.message : String(err)));
  }, [pendingAutopilot, activeSlug, scene, wordMap, goTo, render, showToast]);

  const onBuilt = (slug: string) => {
    setBuiltSlug(slug);
    setExportedSlug(null);
    if (autopilot) setPendingAutopilot(slug);
    else goTo("review");
  };

  const hasFilm = Boolean(activeSlug && scene && wordMap);
  const filmTitle = activeSlug ? formatHumanEpisodeName(activeSlug, locale, scene?.title) : "";
  const doneSteps: Record<DeskStepId, boolean> = {
    idea: Boolean(builtSlug),
    plan: Boolean(builtSlug),
    review: hasFilm && stills.length > 0 && !rendering,
    export: hasFilm && exportedSlug === activeSlug,
  };

  const handleRenderStills = async () => {
    try {
      await render();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  // Only a finished download marks the step done; a failure or a cancel leaves it open.
  const handleExport = async () => {
    const slug = activeSlug;
    const outcome = await exportMp4InBrowser();
    if (outcome === "done") setExportedSlug(slug);
  };

  const copyRepair = async (keyframeId: string, label: string, timeSec: number) => {
    const prompt = buildContextualStagePrompt("qa", {
      episodeSlug: activeSlug,
      locale,
      targetShotId: keyframeId,
      shotCritiqueNote: `Refine camera framing/expression on ${keyframeId} (${label}) at ${timeSec.toFixed(1)}s`,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      showToast(copy.review.repairCopied(keyframeId));
    } catch {
      showToast(isId ? "Gagal menyalin." : "Copy failed.");
    }
  };

  const aspectRatio = scene?.canvasFormat === "9:16" ? "9 / 16" : scene?.canvasFormat === "1:1" ? "1 / 1" : "16 / 9";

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

        <IdeaToFilmPanel onBuilt={onBuilt} builtSlug={builtSlug} />

        <section className="ms-desk-card" id="desk-step-review" data-testid="desk-step-review" aria-labelledby="desk-step-review-title">
          <DeskStepHead
            n={3}
            stepOf={copy.stepOf(3)}
            title={copy.steps[2]!.title}
            titleId="desk-step-review-title"
            icon={<Camera size={17} aria-hidden="true" />}
            done={doneSteps.review ? copy.done : null}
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
              <p data-testid="desk-film-line">
                {copy.review.filmLine(filmTitle, scene.beats.length, scene.cameraTrack.length, scene.canvasFormat)}
              </p>
              <div className="ms-desk-actions">
                <Button variant="primary" size="sm" disabled={rendering} onClick={() => void handleRenderStills()} data-testid="pipeline-render-stills-btn">
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>{rendering ? copy.review.rendering(stills.length + 1 > total ? total : stills.length + 1, total) : copy.review.renderStills}</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setActiveTab("studio")} data-testid="desk-open-studio">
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
            </>
          ) : (
            <div className="ms-desk-empty">{copy.noFilm}</div>
          )}
        </section>

        <section className="ms-desk-card" id="desk-step-export" data-testid="desk-step-export" aria-labelledby="desk-step-export-title">
          <DeskStepHead
            n={4}
            stepOf={copy.stepOf(4)}
            title={copy.steps[3]!.title}
            titleId="desk-step-export-title"
            icon={<Download size={17} aria-hidden="true" />}
            done={doneSteps.export ? copy.done : null}
          />
          {hasFilm ? (
            <div className="ms-field" style={{ gap: 14 }}>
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
              <div className="ms-field">
                <div className="ms-desk-actions">
                  <Button variant="secondary" size="sm" onClick={() => void downloadProjectFile(activeSlug, isId, showToast)} data-testid="desk-save-project">
                    <FileDown size={13} aria-hidden="true" />
                    <span>{copy.export.saveProject}</span>
                  </Button>
                </div>
                <span className="ms-help">{copy.export.saveProjectHelp}</span>
              </div>
              <div className="ms-field">
                <div className="ms-desk-actions">
                  <Button variant="secondary" size="sm" onClick={() => onOpenInfo?.()} data-testid="desk-open-anywhere">
                    <Globe2 size={13} aria-hidden="true" />
                    <span>{copy.export.anywhere}</span>
                  </Button>
                </div>
                <span className="ms-help">{copy.export.anywhereHelp}</span>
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
