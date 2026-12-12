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
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }} data-testid="profile-grid-simulator">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <span className="ms-eyebrow">{t.profileGridHeading}</span>
        <span className="ms-mono mh-muted">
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
              borderRadius: "var(--mds-r-sm)",
              padding: 7,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              background: cell.active
                ? "linear-gradient(160deg, var(--mds-primary-soft), var(--mds-well))"
                : "var(--mds-well)",
              boxShadow: cell.active
                ? "inset 0 0 0 1.5px var(--mds-primary-line)"
                : "var(--mds-shadow-well)",
              overflow: "hidden",
              minWidth: 0,
            }}
          >
            <span
              className="ms-mono"
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                color: cell.active ? "var(--mds-primary-text)" : "var(--mds-ink-3)",
              }}
            >
              {cell.views}
            </span>
            <strong
              style={{
                fontSize: 10.5,
                lineHeight: 1.22,
                color: "var(--mds-ink)",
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
