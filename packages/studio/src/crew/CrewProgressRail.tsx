import { SplitButton, Switch } from "@mehan-studio/ui";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function CrewProgressRail() {
  const locale = useStudioStore((s) => s.locale);
  const autopilot = useStudioStore((s) => s.autopilot);
  const setAutopilot = useStudioStore((s) => s.setAutopilot);
  const crewPrompt = useStudioStore((s) => s.crewPrompt);
  const setCrewPrompt = useStudioStore((s) => s.setCrewPrompt);
  const crewActiveStep = useStudioStore((s) => s.crewActiveStep);
  const triggerCrewBuild = useStudioStore((s) => s.triggerCrewBuild);
  const setByoaiOpen = useStudioStore((s) => s.setByoaiOpen);
  const lintSummary = useStudioStore((s) => s.lintSummary);

  const t = STUDIO_COPY[locale].crew;

  return (
    <div className="mh-tray mh-stack" style={{ gap: 10 }} data-testid="crew-progress-rail">
      <div className="mh-row" style={{ width: "100%" }}>
        <input
          type="text"
          className="mh-input"
          style={{ flex: "1 1 200px", minWidth: 0 }}
          value={crewPrompt}
          onChange={(e) => setCrewPrompt(e.target.value)}
          placeholder={t.promptPlaceholder}
          data-testid="crew-prompt-input"
        />
        <label className="mh-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 600 }}>
          <Switch
            checked={autopilot}
            onChange={setAutopilot}
            ariaLabel={t.autopilot}
            testId="autopilot-switch"
          />
          <span>{t.autopilot}</span>
        </label>
        <SplitButton
          primaryLabel={t.buildFilm}
          onPrimaryClick={() => void triggerCrewBuild()}
          secondaryLabel={t.byoaiShort}
          secondaryAriaLabel={t.byoaiTooltip}
          onSecondaryClick={() => setByoaiOpen(true)}
          primaryTestId="build-film-btn"
          secondaryTestId="open-byoai-btn"
        />
      </div>

      <div className="mh-between">
        <ol className="mh-stepper">
          {t.steps.map((stepLabel, idx) => {
            const stepNum = idx + 1;
            const cls =
              crewActiveStep > stepNum || crewActiveStep === 6
                ? "mh-step is-done"
                : crewActiveStep === stepNum
                  ? "mh-step is-active"
                  : "mh-step";
            return (
              <li key={stepLabel} className={cls} data-step={stepNum}>
                {stepLabel}
              </li>
            );
          })}
        </ol>
        <span
          className={`mh-badge ${lintSummary.ok ? "mh-badge-success" : "mh-badge-warning"}`}
          data-testid="lint-status-badge"
        >
          {lintSummary.ok
            ? t.lintReady
            : t.lintIssues(lintSummary.errorCount, lintSummary.warnCount)}
        </span>
      </div>
    </div>
  );
}
