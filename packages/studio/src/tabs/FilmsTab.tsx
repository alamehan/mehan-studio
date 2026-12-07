import { Button } from "@mehan-studio/ui";
import { Download, Play, Plus } from "lucide-react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function FilmsTab() {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const loadState = useStudioStore((s) => s.loadState);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);

  const t = STUDIO_COPY[locale].films;

  return (
    <div className="mh-stack" data-testid="panel-films">
      <div className="mh-between">
        <div>
          <h2 className="mh-h2">{t.heading}</h2>
          <p className="mh-muted">{t.subtitle}</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setNewFilmOpen(true)}>
          <Plus size={14} />
          <span>{STUDIO_COPY[locale].topbar.newFilm}</span>
        </Button>
      </div>

      <div className="mh-grid-3">
        {episodes.map((slug) => {
          const isCurrent = slug === activeSlug;
          return (
            <div key={slug} className="mh-card mh-stack" style={{ gap: 10 }}>
              <div className="mh-between">
                <strong className="mh-h3" style={{ overflowWrap: "anywhere" }}>
                  {slug}
                </strong>
                {isCurrent ? (
                  <span className="mh-badge mh-badge-accent">{t.activeBadge}</span>
                ) : null}
              </div>

              {isCurrent && scene ? (
                <div className="mh-row">
                  <span className="mh-badge">{scene.canvasFormat}</span>
                  <span className="mh-badge">{scene.styleId}</span>
                  <span className="mh-badge">{scene.beats.length} beats</span>
                </div>
              ) : null}

              <div className="mh-tray mh-stack" style={{ gap: 4 }}>
                <span className="mh-muted" style={{ fontSize: 11.5 }}>
                  {t.exportCmdLabel}
                </span>
                <code
                  className="mh-code"
                  style={{ display: "block", overflowWrap: "anywhere" }}
                >
                  mstudio render {slug}
                </code>
              </div>

              <div className="mh-row">
                <Button
                  variant="secondary"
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
                    variant="ghost"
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
