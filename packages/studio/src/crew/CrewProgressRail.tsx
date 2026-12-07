import { SplitButton, Switch, TextField } from "@mehan-studio/ui";
import { Sparkles } from "lucide-react";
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
    <div className="ms-crew-rail" data-testid="crew-progress-rail">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <TextField
            compact
            value={crewPrompt}
            onChange={(e) => setCrewPrompt(e.target.value)}
            placeholder={t.promptPlaceholder}
            testId="crew-prompt-input"
          />
        </div>

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            color: "var(--mds-ink-2)",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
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

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          <ol className="ms-crew-steps">
            {t.steps.map((stepLabel, idx) => {
              const stepNum = idx + 1;
              const cls =
                crewActiveStep > stepNum || crewActiveStep === 6
                  ? "ms-crew-step is-done"
                  : crewActiveStep === stepNum
                    ? "ms-crew-step is-active"
                    : "ms-crew-step";
              return (
                <li key={stepLabel} className={cls} data-step={stepNum}>
                  <span>{stepLabel}</span>
                </li>
              );
            })}
          </ol>

          <div className="ms-quick-chips ms-hide-mobile">
            {t.quickRevisions.map((qr) => (
              <button
                key={qr.label}
                type="button"
                className="ms-chip"
                onClick={() => setCrewPrompt(qr.prompt)}
              >
                <Sparkles size={10} />
                <span>{qr.label}</span>
              </button>
            ))}
          </div>
        </div>

        <span
          className={`ms-badge ${lintSummary.ok ? "is-success" : "is-warning"}`}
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
