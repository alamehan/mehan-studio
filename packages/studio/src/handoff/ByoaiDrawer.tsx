import { Button, Drawer } from "@mehan-studio/ui";
import { useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import {
  type ByoaiSalvageReport,
  buildByoaiEpisodePrompt,
  salvageByoaiResponse,
} from "./byoaiSalvage.js";

export function ByoaiDrawer() {
  const byoaiOpen = useStudioStore((s) => s.byoaiOpen);
  const setByoaiOpen = useStudioStore((s) => s.setByoaiOpen);
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const crewPrompt = useStudioStore((s) => s.crewPrompt);
  const replaceScene = useStudioStore((s) => s.replaceScene);

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [rawPaste, setRawPaste] = useState("");
  const [report, setReport] = useState<ByoaiSalvageReport | null>(null);
  const [copiedRepair, setCopiedRepair] = useState(false);

  const t = STUDIO_COPY[locale].byoai;

  const handleCopyPrompt = async () => {
    if (!scene) return;
    const promptText = buildByoaiEpisodePrompt(scene, crewPrompt, locale);
    try {
      await navigator.clipboard?.writeText(promptText);
    } catch {
      // Clipboard may be restricted in headless test contexts
    }
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleApplySalvage = async () => {
    if (!scene || !rawPaste.trim()) return;
    const out = salvageByoaiResponse(rawPaste, scene);
    setReport(out);
    if (out.ok && out.salvagedScene) {
      const ok = await replaceScene(out.salvagedScene);
      if (ok) {
        setRawPaste("");
      }
    }
  };

  const handleCopyRepair = async () => {
    if (!report?.repairPrompt) return;
    try {
      await navigator.clipboard?.writeText(report.repairPrompt);
    } catch {
      // Ignore headless clipboard restriction
    }
    setCopiedRepair(true);
    setTimeout(() => setCopiedRepair(false), 1800);
  };

  return (
    <Drawer
      open={byoaiOpen}
      title={t.drawerTitle}
      closeLabel={t.closeBtn}
      onClose={() => setByoaiOpen(false)}
      testId="byoai-drawer"
    >
      <div className="mh-tray mh-stack" style={{ gap: 10 }}>
        <div className="mh-between">
          <strong className="mh-h3">{t.step1Title}</strong>
          {copiedPrompt ? (
            <span className="mh-badge mh-badge-success" data-testid="byoai-copied-badge">
              {t.copiedBadge}
            </span>
          ) : null}
        </div>
        <p className="mh-muted">{t.step1Desc}</p>
        <Button
          variant="secondary"
          onClick={handleCopyPrompt}
          disabled={!scene}
          data-testid="byoai-copy-prompt-btn"
        >
          {t.copyPromptBtn}
        </Button>
      </div>

      <div className="mh-tray mh-stack" style={{ gap: 10 }}>
        <strong className="mh-h3">{t.step2Title}</strong>
        <p className="mh-muted">{t.step2Desc}</p>
        <textarea
          className="mh-textarea mh-mono"
          rows={7}
          value={rawPaste}
          onChange={(e) => setRawPaste(e.target.value)}
          placeholder={t.pastePlaceholder}
          data-testid="byoai-paste-textarea"
        />
        <Button
          variant="primary"
          onClick={handleApplySalvage}
          disabled={!scene || !rawPaste.trim()}
          data-testid="byoai-salvage-apply-btn"
        >
          {t.applySalvageBtn}
        </Button>
      </div>

      {report ? (
        <div
          className={report.ok ? "mh-alert" : "mh-error-summary"}
          data-testid="byoai-salvage-report"
          data-salvage-ok={String(report.ok)}
        >
          <div className="mh-stack" style={{ gap: 6, width: "100%" }}>
            <div className="mh-row">
              <span className={`mh-badge ${report.ok ? "mh-badge-success" : "mh-badge-danger"}`}>
                {report.ok ? `OK · ${report.salvagedBeatCount} beats` : "Needs Repair"}
              </span>
              {report.appliedLayers.map((layer) => (
                <span key={layer} className="mh-badge mh-mono">
                  {layer}
                </span>
              ))}
            </div>
            {report.warnings.map((w, idx) => (
              <p key={idx} style={{ fontSize: 12.5 }}>
                {w}
              </p>
            ))}
            {report.repairPrompt ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyRepair}
                data-testid="byoai-copy-repair-btn"
              >
                {copiedRepair ? t.copiedBadge : t.copyRepairBtn}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
