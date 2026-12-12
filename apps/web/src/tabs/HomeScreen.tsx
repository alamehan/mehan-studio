import { Button, Select, TextField } from "@mehan-studio/ui";
import { CheckCircle2, FolderOpen, Lock, Plus, Settings2, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { BRAND_COPY } from "../i18n/brandCopy.js";
import { useFilmSetup } from "../settings/filmSetup.js";
import { useSettingsStore } from "../settings/studioSettings.js";
import { useStudioStore } from "../store/studioStore.js";
import { formatHumanEpisodeName } from "./StudioTab.js";

/** Home: the Owner's films (search, tags), a new film, and the one-time studio setup. */
export function HomeScreen({ onImport }: { onImport: () => void }) {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const loadState = useStudioStore((s) => s.loadState);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setDeskFocus = useStudioStore((s) => s.setDeskFocus);
  const setBuiltSlug = useStudioStore((s) => s.setDeskBuiltSlug);
  const showToast = useStudioStore((s) => s.showToast);
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const filmMeta = useSettingsStore((s) => s.filmMeta);
  const setFilmMeta = useSettingsStore((s) => s.setFilmMeta);
  const resetSetup = useFilmSetup((s) => s.resetFromDefaults);
  const c = BRAND_COPY[locale].home;
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");

  const allTags = useMemo(() => [...new Set(episodes.flatMap((slug) => filmMeta[slug]?.tags ?? []))].sort(), [episodes, filmMeta]);
  const films = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return episodes
      .map((slug) => ({
        slug,
        title: formatHumanEpisodeName(slug, locale, slug === activeSlug ? scene?.title : undefined),
        meta: filmMeta[slug],
      }))
      .filter((f) => (!q || `${f.title} ${f.slug} ${(f.meta?.tags ?? []).join(" ")}`.toLocaleLowerCase().includes(q)) && (!tag || f.meta?.tags.includes(tag)))
      .sort((a, b) => (b.meta?.updatedIso ?? "").localeCompare(a.meta?.updatedIso ?? "") || a.title.localeCompare(b.title));
  }, [episodes, filmMeta, query, tag, locale, activeSlug, scene?.title]);

  const newFilm = () => {
    resetSetup();
    setBuiltSlug(null);
    setActiveTab("pipeline");
    setDeskFocus("story");
  };

  const open = async (slug: string) => {
    if (slug !== activeSlug) await loadState(slug);
    setBuiltSlug(slug);
    setActiveTab("pipeline");
    setDeskFocus("preproduction");
  };

  const saveTags = (slug: string) => {
    const tags = [...new Set(tagDraft.split(",").map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
    setFilmMeta(slug, { tags });
    setEditing(null);
  };

  return (
    <main className="ms-desk" data-testid="home-screen" aria-labelledby="home-title">
      <div className="ms-desk-inner">
        <header className="ms-desk-head">
          <h2 id="home-title">{c.title}</h2>
          <p>{c.lede}</p>
        </header>

        {!settings.firstRunDone ? (
          <section className="ms-desk-card" data-testid="home-setup-card" aria-labelledby="home-setup-title">
            <div className="ms-desk-card-head">
              <h3 id="home-setup-title">
                <Sparkles size={17} aria-hidden="true" />
                {c.setupTitle}
              </h3>
            </div>
            <p style={{ margin: 0 }}>{c.setupLede}</p>
            <ol className="ms-desk-text" style={{ margin: 0, paddingInlineStart: 20, display: "grid", gap: 4 }}>
              <li>{c.setupBrand}</li>
              <li>{c.setupVoice}</li>
              <li>{c.setupAi}</li>
            </ol>
            <div className="ms-desk-actions">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  update((s) => ({ ...s, firstRunDone: true }));
                  showToast(c.setupDoneToast);
                }}
                data-testid="home-use-recommended"
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>{c.useRecommended}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  update((s) => ({ ...s, firstRunDone: true }));
                  setActiveTab("settings");
                }}
                data-testid="home-customize"
              >
                <Settings2 size={13} aria-hidden="true" />
                <span>{c.customize}</span>
              </Button>
            </div>
          </section>
        ) : null}

        <div className="ms-desk-actions">
          <Button variant="primary" onClick={newFilm} data-testid="home-new-film">
            <Plus size={15} aria-hidden="true" />
            <span>{c.newFilm}</span>
          </Button>
          <Button variant="secondary" onClick={onImport} data-testid="home-import">
            <FolderOpen size={15} aria-hidden="true" />
            <span>{c.import}</span>
          </Button>
        </div>

        {episodes.length > 0 ? (
          <>
            <div className="ms-desk-row" style={{ alignItems: "end" }}>
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <TextField label={c.search} value={query} onChange={(e) => setQuery(e.target.value)} type="search" testId="home-search" />
              </div>
              {allTags.length > 0 ? (
                <div className="ms-field" style={{ minWidth: 160 }}>
                  <span className="ms-label">{c.tagFilter}</span>
                  <Select
                    ariaLabel={c.tagFilter}
                    value={tag}
                    onChange={setTag}
                    options={[{ value: "", label: c.allTags }, ...allTags.map((t) => ({ value: t, label: t }))]}
                    compact
                    testId="home-tag-filter"
                  />
                </div>
              ) : null}
              <span className="ms-help" data-testid="home-film-count">
                {c.filmCount(films.length)}
              </span>
            </div>
            {films.length > 0 ? (
              <ul className="ms-home-grid" data-testid="home-film-grid">
                {films.map((f) => (
                  <li key={f.slug} style={{ display: "flex", minWidth: 0 }}>
                    <article className={`ms-home-film ${f.slug === activeSlug ? "is-active" : ""}`} style={{ flex: 1 }} data-testid={`home-film-${f.slug}`}>
                      <h3>{f.title}</h3>
                      <span className="ms-help ms-mono" style={{ overflowWrap: "anywhere" }}>
                        {f.slug}
                      </span>
                      <div className="ms-desk-actions" style={{ gap: 6 }}>
                        {f.meta?.lock ? (
                          <span className="ms-badge is-success">
                            <Lock size={11} aria-hidden="true" />
                            {c.approved}
                          </span>
                        ) : null}
                        {(f.meta?.tags ?? []).map((t) => (
                          <span key={t} className="ms-badge">
                            {t}
                          </span>
                        ))}
                      </div>
                      {editing === f.slug ? (
                        <TextField
                          label={c.tagsLabel}
                          value={tagDraft}
                          placeholder={c.tagsPlaceholder}
                          onChange={(e) => setTagDraft(e.target.value)}
                          onBlur={() => saveTags(f.slug)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveTags(f.slug);
                          }}
                          autoFocus
                          testId={`home-tags-input-${f.slug}`}
                        />
                      ) : null}
                      <div className="ms-desk-actions" style={{ gap: 6 }}>
                        <Button variant={f.slug === activeSlug ? "primary" : "secondary"} size="sm" onClick={() => void open(f.slug)} data-testid={`home-open-${f.slug}`}>
                          <span>{f.slug === activeSlug ? c.continueLabel : c.open}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setTagDraft((f.meta?.tags ?? []).join(", "));
                            setEditing(f.slug);
                          }}
                          data-testid={`home-tags-${f.slug}`}
                        >
                          <span>{c.tagsLabel}</span>
                        </Button>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="ms-desk-empty">{c.noMatch}</div>
            )}
          </>
        ) : (
          <div className="ms-desk-empty" data-testid="home-empty">
            {c.empty}
          </div>
        )}
      </div>
    </main>
  );
}
