import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function ProfileGrid({ scene }: { scene: SceneDocumentV1 }) {
  const locale = useStudioStore((s) => s.locale);
  const channelBrand = useStudioStore((s) => s.channelBrand);
  const t = STUDIO_COPY[locale].inspector;

  const firstHook =
    scene.beats[0]?.rawScript
      .replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, "$1")
      .split(/\s+/)
      .slice(0, 5)
      .join(" ") || scene.episodeSlug;

  const cells = [
    { id: "active", title: firstHook, views: "NEW", active: true },
    { id: "prev-1", title: "Why Gold Dissolves", views: "142K", active: false },
    { id: "prev-2", title: "3s Physics Paradox", views: "89K", active: false },
  ];

  return (
    <div className="mh-tray mh-stack" style={{ gap: 8 }} data-testid="profile-grid-simulator">
      <div className="mh-between">
        <span className="mh-label">{t.profileGridHeading}</span>
        <span className="mh-mono mh-muted">
          {channelBrand?.watermarkHandle || "@mehanstudio"}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 6,
        }}
      >
        {cells.map((cell) => (
          <div
            key={cell.id}
            style={{
              aspectRatio: "9 / 16",
              borderRadius: "var(--mh-r-sm)",
              padding: 6,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              background: cell.active
                ? "linear-gradient(160deg, var(--mh-accent-soft), var(--mh-well))"
                : "var(--mh-well)",
              boxShadow: cell.active
                ? "0 0 0 1.5px var(--mh-accent)"
                : "var(--mh-shadow-well)",
              overflow: "hidden",
              minWidth: 0,
            }}
          >
            <span
              className="mh-mono"
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: cell.active ? "var(--mh-accent-text)" : "var(--mh-ink-3)",
              }}
            >
              {cell.views}
            </span>
            <strong
              style={{
                fontSize: 10.5,
                lineHeight: 1.2,
                color: "var(--mh-ink)",
                overflowWrap: "anywhere",
              }}
            >
              {cell.title}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}
