import { Button, EmptyState } from "@mehan-studio/ui";
import { Download, Play, Plus, Terminal } from "lucide-react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import { FRIENDLY_EPISODE_LABELS } from "./StudioTab.js";

export function FilmsTab() {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const loadState = useStudioStore((s) => s.loadState);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);

  const t = STUDIO_COPY[locale].films;

  if (episodes.length === 0) {
    return (
      <div data-testid="panel-films">
        <EmptyState
          hero
          title={t.emptyTitle}
          description={t.emptyDesc}
          action={
            <Button variant="primary" onClick={() => setNewFilmOpen(true)}>
              <Plus size={15} />
              <span>{STUDIO_COPY[locale].topbar.newFilm}</span>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="panel-films">
      <div className="ms-page-head">
        <div>
          <h2>{t.heading}</h2>
          <p>{t.subtitle}</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setNewFilmOpen(true)}>
          <Plus size={14} />
          <span>{STUDIO_COPY[locale].topbar.newFilm}</span>
        </Button>
      </div>

      <div className="ms-grid-3">
        {episodes.map((slug) => {
          const isCurrent = slug === activeSlug;
          const friendly = FRIENDLY_EPISODE_LABELS[slug];
          const displayTitle = friendly
            ? locale === "id"
              ? friendly.id
              : friendly.en
            : slug.replace(/-/g, " ");
          const inferredStyleId =
            isCurrent && scene ? scene.styleId : (friendly?.styleId ?? "cinema-3d");
          const packPreview = stylePacks.find((sp) => sp.id === inferredStyleId)?.previewUrl;

          return (
            <div key={slug} className="ms-panel" style={{ padding: 14, gap: 12 }}>
              {packPreview ? (
                <div
                  style={{
                    width: "100%",
                    aspectRatio: "16 / 9",
                    borderRadius: "var(--mds-r-md)",
                    overflow: "hidden",
                    background: "var(--mds-well)",
                    position: "relative",
                  }}
                >
                  <img
                    src={packPreview}
                    alt=""
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                  {isCurrent ? (
                    <span
                      className="ms-badge is-primary"
                      style={{ position: "absolute", top: 8, left: 8 }}
                    >
                      {t.activeBadge}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ fontSize: 15, fontWeight: 750 }}>
                    {displayTitle}
                  </strong>
                  {!packPreview && isCurrent ? (
                    <span className="ms-badge is-primary">{t.activeBadge}</span>
                  ) : null}
                </div>
                <span className="ms-mono ms-help">{slug}</span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                <span className="ms-badge">{friendly?.tag ?? inferredStyleId}</span>
                {isCurrent && scene ? (
                  <>
                    <span className="ms-badge ms-mono">{scene.canvasFormat}</span>
                    {scene.scenes.length > 0 ? (
                      <span className="ms-badge">
                        {scene.scenes.length} {locale === "id" ? "adegan" : "scenes"}
                      </span>
                    ) : null}
                    <span className="ms-badge">
                      {scene.beats.length} {locale === "id" ? "dialog" : "beats"}
                    </span>
                  </>
                ) : (
                  <span className="ms-badge ms-mono">60fps</span>
                )}
              </div>

              <details className="ms-details">
                <summary style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Terminal size={12} />
                  <span>{t.exportCmdLabel}</span>
                </summary>
                <code className="ms-mono" style={{ display: "block", overflowWrap: "anywhere" }}>
                  mstudio render {slug}
                </code>
              </details>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Button
                  variant={isCurrent ? "secondary" : "primary"}
                  size="sm"
                  onClick={async () => {
                    if (!isCurrent) {
                      await loadState(slug);
                    }
                    setActiveTab("studio");
                  }}
                  data-testid={`open-episode-${slug}`}
                >
                  <Play size={13} />
                  <span>{t.openInStudio}</span>
                </Button>
                {isCurrent ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isExportingMp4}
                    onClick={() => void exportMp4InBrowser()}
                  >
                    <Download size={13} />
                    <span>MP4</span>
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
