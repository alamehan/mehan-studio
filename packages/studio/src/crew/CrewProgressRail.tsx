import type { AssetAssemblyPolicy } from "@mehan-studio/schema";
import { Popover, Segmented, Select, SplitButton, Switch, TextField } from "@mehan-studio/ui";
import { Sparkles, Wand2 } from "lucide-react";
import { STUDIO_COPY } from "../i18n/copy.js";
import {
  type CastModeChoice,
  type PromptDurationTarget,
  useStudioStore,
} from "../store/studioStore.js";

export function CrewProgressRail() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const patchScene = useStudioStore((s) => s.patchScene);
  const autopilot = useStudioStore((s) => s.autopilot);
  const setAutopilot = useStudioStore((s) => s.setAutopilot);
  const crewPrompt = useStudioStore((s) => s.crewPrompt);
  const setCrewPrompt = useStudioStore((s) => s.setCrewPrompt);
  const crewDurationTarget = useStudioStore((s) => s.crewDurationTarget);
  const setCrewDurationTarget = useStudioStore((s) => s.setCrewDurationTarget);
  const crewAssetPolicy = useStudioStore((s) => s.crewAssetPolicy);
  const setCrewAssetPolicy = useStudioStore((s) => s.setCrewAssetPolicy);
  const crewCastMode = useStudioStore((s) => s.crewCastMode);
  const setCrewCastMode = useStudioStore((s) => s.setCrewCastMode);
  const crewActiveStep = useStudioStore((s) => s.crewActiveStep);
  const triggerCrewBuild = useStudioStore((s) => s.triggerCrewBuild);
  const setByoaiOpen = useStudioStore((s) => s.setByoaiOpen);
  const lintSummary = useStudioStore((s) => s.lintSummary);

  const t = STUDIO_COPY[locale].crew;
  const isActivelyBuilding = crewActiveStep > 0 && crewActiveStep < 6;

  return (
    <div className="ms-crew-rail" data-testid="crew-progress-rail">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <TextField
            compact
            value={crewPrompt}
            onChange={(e) => setCrewPrompt(e.target.value)}
            placeholder={t.promptPlaceholder}
            testId="crew-prompt-input"
          />
        </div>

        <div className="ms-hide-mobile" style={{ width: 138, flexShrink: 0 }}>
          <Select
            compact
            ariaLabel={locale === "id" ? "Skala cerita" : "Story length"}
            value={crewDurationTarget}
            onChange={(val) => setCrewDurationTarget(val as PromptDurationTarget)}
            options={[
              {
                value: "short15s",
                label: locale === "id" ? "Singkat (~15d)" : "Short (~15s)",
              },
              {
                value: "standard",
                label: locale === "id" ? "Multi-Adegan" : "Multi-Scene",
              },
              {
                value: "full60s",
                label: locale === "id" ? "Cerita ~1 Menit" : "Full ~1 Min",
              },
            ]}
            testId="prompt-duration-select"
          />
        </div>

        <SplitButton
          primaryLabel={t.buildFilm}
          onPrimaryClick={() => void triggerCrewBuild()}
          secondaryLabel={t.byoaiShort}
          secondaryAriaLabel={t.byoaiTooltip}
          onSecondaryClick={() => setByoaiOpen(true)}
          primaryTestId="build-film-btn"
          secondaryTestId="open-byoai-btn"
        />

        <div className="ms-hide-mobile">
          <Popover
            variant="ghost"
            align="end"
            triggerIcon={<Wand2 size={13} />}
            triggerLabel={locale === "id" ? "Ide" : "Ideas"}
            ariaLabel={locale === "id" ? "Ide Cerita & Pengaturan AI" : "Story Ideas & AI Options"}
            testId="crew-options-popover"
          >
            <span className="ms-eyebrow">
              {locale === "id" ? "Contoh Cerita Universal" : "Universal Story Starters"}
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {t.quickRevisions.map((qr) => (
                <button
                  key={qr.label}
                  type="button"
                  className="ms-entity-row"
                  onClick={() => {
                    setCrewPrompt(qr.prompt);
                    if (/1[-\s]?(?:minute|menit)/i.test(qr.prompt)) {
                      setCrewDurationTarget("full60s");
                    } else {
                      setCrewDurationTarget("standard");
                    }
                  }}
                >
                  <Sparkles size={12} />
                  <span>{qr.label}</span>
                </button>
              ))}
            </div>

            <div className="ms-section-divider" />

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="ms-eyebrow">
                {locale === "id" ? "Mode Pemeran Panggung" : "Stage Cast Mode"}
              </span>
              <Segmented<CastModeChoice>
                ariaLabel={locale === "id" ? "Mode Pemeran Panggung" : "Stage Cast Mode"}
                value={crewCastMode}
                onChange={setCrewCastMode}
                testIdPrefix="crew-cast-mode"
                options={[
                  { value: "stickman", label: "Stickman" },
                  { value: "mannequin", label: locale === "id" ? "Manekin" : "Mannequin" },
                  {
                    value: "object_only",
                    label: locale === "id" ? "Objek" : "Objects",
                  },
                ]}
              />
            </div>

            <div className="ms-section-divider" />

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="ms-eyebrow">{STUDIO_COPY[locale].assetPolicies.label}</span>
              <Segmented<AssetAssemblyPolicy>
                ariaLabel={STUDIO_COPY[locale].assetPolicies.label}
                value={scene?.assetPolicy ?? crewAssetPolicy}
                onChange={(nextPol) => {
                  setCrewAssetPolicy(nextPol);
                  if (scene) {
                    void patchScene([{ path: "assetPolicy", value: nextPol }]);
                  }
                }}
                testIdPrefix="crew-asset-policy"
                options={[
                  { value: "local_only", label: STUDIO_COPY[locale].assetPolicies.localOnlyLabel },
                  { value: "smart_hybrid", label: STUDIO_COPY[locale].assetPolicies.smartHybridLabel },
                  { value: "custom_code", label: STUDIO_COPY[locale].assetPolicies.customCodeLabel },
                ]}
              />
            </div>

            <div className="ms-section-divider" />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="ms-label">{t.autopilot}</span>
              <Switch
                checked={autopilot}
                onChange={setAutopilot}
                ariaLabel={t.autopilot}
                testId="autopilot-switch"
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="ms-label">
                {locale === "id" ? "Pemeriksa Panggung" : "Stage Check"}
              </span>
              <span
                className={`ms-badge ${lintSummary.ok ? "is-success" : "is-warning"}`}
                data-testid="lint-status-badge"
              >
                {lintSummary.ok
                  ? t.lintReady
                  : t.lintIssues(lintSummary.errorCount, lintSummary.warnCount)}
              </span>
            </div>
          </Popover>
        </div>

        {!lintSummary.ok ? (
          <span className="ms-badge is-warning" data-testid="lint-warning-inline">
            {t.lintIssues(lintSummary.errorCount, lintSummary.warnCount)}
          </span>
        ) : null}
      </div>

      {scene || isActivelyBuilding ? (
        <ol className="ms-crew-steps" data-testid="factory-pipeline-stepper">
          {t.steps.map((stepLabel, idx) => {
            const stepNum = idx + 1;
            const isStageReady = !isActivelyBuilding && Boolean(scene);
            const cls = isStageReady
              ? stepNum < 6 || lintSummary.ok
                ? "ms-crew-step is-done"
                : "ms-crew-step is-active"
              : crewActiveStep > stepNum
                ? "ms-crew-step is-done"
                : crewActiveStep === stepNum
                  ? "ms-crew-step is-active"
                  : "ms-crew-step";
            return (
              <li key={stepLabel} className={cls} data-step={stepNum}>
                <span>{isStageReady && (stepNum < 6 || lintSummary.ok) ? `✓ ${stepLabel}` : stepLabel}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
