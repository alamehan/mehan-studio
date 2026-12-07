import { ExternalLink } from "lucide-react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function GuidesTab() {
  const locale = useStudioStore((s) => s.locale);
  const t = STUDIO_COPY[locale].guides;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="panel-guides">
      <div className="ms-page-head">
        <div>
          <h2>{t.heading}</h2>
          <p>{t.subtitle}</p>
        </div>
      </div>

      <div className="ms-grid-2">
        {t.cards.map((card) => (
          <div key={card.badge} className="ms-panel" style={{ padding: 18, gap: 10 }}>
            <div>
              <span className="ms-badge is-primary">{card.badge}</span>
            </div>
            <strong style={{ fontSize: 16, fontWeight: 750 }}>{card.title}</strong>
            <p style={{ margin: 0, color: "var(--mds-ink-2)", lineHeight: 1.55 }}>{card.body}</p>
            {card.showDirectoryLink ? (
              <a
                href="https://airace.lol"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: "var(--mds-primary-text)",
                  textDecoration: "none",
                  marginTop: 2,
                }}
              >
                <span>{t.freeAiDirectoryLabel}</span>
                <ExternalLink size={12} />
              </a>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
