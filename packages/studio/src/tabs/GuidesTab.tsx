import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function GuidesTab() {
  const locale = useStudioStore((s) => s.locale);
  const t = STUDIO_COPY[locale].guides;

  return (
    <div className="mh-stack" data-testid="panel-guides">
      <div>
        <h2 className="mh-h2">{t.heading}</h2>
        <p className="mh-muted">{t.subtitle}</p>
      </div>

      <div className="mh-grid-2">
        {t.cards.map((card) => (
          <div key={card.badge} className="mh-card mh-stack" style={{ gap: 10 }}>
            <div className="mh-between">
              <span className="mh-badge mh-badge-accent">{card.badge}</span>
            </div>
            <strong className="mh-h3">{card.title}</strong>
            <p className="mh-muted" style={{ lineHeight: 1.55 }}>
              {card.body}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
