import { Button, Drawer, Textarea } from "@mehan-studio/ui";
import { Check, Copy, Sparkles } from "lucide-react";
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
      <div className="ms-tray-group">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <strong style={{ fontSize: 14, fontWeight: 700 }}>{t.step1Title}</strong>
          {copiedPrompt ? (
            <span className="ms-badge is-success" data-testid="byoai-copied-badge">
              <Check size={11} />
              <span>{t.copiedBadge}</span>
            </span>
          ) : null}
        </div>
        <p className="ms-help" style={{ margin: 0 }}>
          {t.step1Desc}
        </p>
        <Button
          variant="secondary"
          onClick={handleCopyPrompt}
          disabled={!scene}
          data-testid="byoai-copy-prompt-btn"
        >
          <Copy size={14} />
          <span>{t.copyPromptBtn}</span>
        </Button>
      </div>

      <div className="ms-tray-group">
        <strong style={{ fontSize: 14, fontWeight: 700 }}>{t.step2Title}</strong>
        <p className="ms-help" style={{ margin: 0 }}>
          {t.step2Desc}
        </p>
        <Textarea
          mono
          rows={7}
          value={rawPaste}
          onChange={(e) => setRawPaste(e.target.value)}
          placeholder={t.pastePlaceholder}
          testId="byoai-paste-textarea"
        />
        <Button
          variant="primary"
          onClick={handleApplySalvage}
          disabled={!scene || !rawPaste.trim()}
          data-testid="byoai-salvage-apply-btn"
        >
          <Sparkles size={14} />
          <span>{t.applySalvageBtn}</span>
        </Button>
      </div>

      {report ? (
        <div
          className="ms-tray-group"
          style={{
            background: report.ok ? "var(--mds-success-soft)" : "var(--mds-danger-soft)",
          }}
          data-testid="byoai-salvage-report"
          data-salvage-ok={String(report.ok)}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className={`ms-badge ${report.ok ? "is-success" : "is-danger"}`}>
              {report.ok
                ? t.salvageOkBadge(report.salvagedBeatCount)
                : t.salvageFailBadge}
            </span>
          </div>

          {report.warnings.map((w, idx) => (
            <p key={idx} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              {w}
            </p>
          ))}

          {report.appliedLayers.length > 0 ? (
            <details className="ms-details">
              <summary>{t.pipelineDetailsLabel}</summary>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {report.appliedLayers.map((layer) => (
                  <span key={layer} className="ms-badge ms-mono">
                    {layer}
                  </span>
                ))}
              </div>
            </details>
          ) : null}

          {report.repairPrompt ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCopyRepair}
              data-testid="byoai-copy-repair-btn"
            >
              <Copy size={13} />
              <span>{copiedRepair ? t.copiedBadge : t.copyRepairBtn}</span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
