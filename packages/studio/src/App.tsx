import { Button, ColorSwatch, Dialog, Segmented, Tabs } from "@mehan-studio/ui";
import { Clapperboard, Download, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { ByoaiDrawer } from "./handoff/ByoaiDrawer.js";
import { STUDIO_COPY } from "./i18n/copy.js";
import { type MehanAccent, type StudioTabId, useStudioStore } from "./store/studioStore.js";
import { FilmsTab } from "./tabs/FilmsTab.js";
import { GuidesTab } from "./tabs/GuidesTab.js";
import { SettingsTab } from "./tabs/SettingsTab.js";
import { StudioTab } from "./tabs/StudioTab.js";
import { StylesBrandTab } from "./tabs/StylesBrandTab.js";

const ACCENT_SWATCHES: readonly { id: MehanAccent; hex: string; label: string }[] = [
  { id: "blueberry", hex: "#2563eb", label: "Blueberry" },
  { id: "tangerine", hex: "#c34c00", label: "Tangerine" },
  { id: "strawberry", hex: "#d42a5f", label: "Strawberry" },
  { id: "mint", hex: "#00825a", label: "Mint" },
  { id: "grape", hex: "#7c3aed", label: "Grape" },
];

export function App() {
  const locale = useStudioStore((s) => s.locale);
  const setLocale = useStudioStore((s) => s.setLocale);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const accent = useStudioStore((s) => s.accent);
  const setAccent = useStudioStore((s) => s.setAccent);
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const loadState = useStudioStore((s) => s.loadState);
  const scene = useStudioStore((s) => s.scene);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const newFilmOpen = useStudioStore((s) => s.newFilmOpen);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const createNewEpisode = useStudioStore((s) => s.createNewEpisode);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const toastMessage = useStudioStore((s) => s.toastMessage);
  const showToast = useStudioStore((s) => s.showToast);

  const [newSlug, setNewSlug] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [newStyleId, setNewStyleId] = useState("cinema-3d");

  useEffect(() => {
    document.documentElement.dataset.theme = useStudioStore.getState().theme;
    document.documentElement.style.colorScheme = useStudioStore.getState().theme;
    document.documentElement.dataset.accent = useStudioStore.getState().accent;
    document.documentElement.lang = useStudioStore.getState().locale;
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timer = setTimeout(() => showToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toastMessage, showToast]);

  const t = STUDIO_COPY[locale];

  const tabItems: readonly { id: StudioTabId; label: string }[] = [
    { id: "studio", label: t.tabs.studio },
    { id: "films", label: t.tabs.films },
    { id: "styles-brand", label: t.tabs.stylesBrand },
    { id: "guides", label: t.tabs.guides },
    { id: "settings", label: t.tabs.settings },
  ];

  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <style>{`
        @media (max-width: 860px) {
          .ms-ws-stage-first { order: -1; }
          .mh-tabs { gap: 12px; }
          .ms-hide-mobile { display: none !important; }
        }
      `}</style>
      <header className="mh-topbar" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="mh-row" style={{ gap: 10, minWidth: 0 }}>
          {/* Authentic Mehan 2.5D Perceptual-Lip Brand Emblem */}
          <svg
            width="34"
            height="34"
            viewBox="0 0 34 34"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          >
            <rect x="2" y="4" width="30" height="28" rx="9" fill="var(--mh-primary-lip, #1445b2)" />
            <rect x="2" y="2" width="30" height="27" rx="9" fill="var(--mh-accent, #2563eb)" />
            <path
              d="M9.5 21.5V10h3.3l4.2 6.6L21.2 10h3.3v11.5h-3v-6.3l-3.6 5.5h-1.8l-3.6-5.5v6.3h-3z"
              fill="#ffffff"
            />
          </svg>
          <div style={{ minWidth: 0 }}>
            <strong className="mh-h3" style={{ display: "block" }}>
              Mehan Studio
            </strong>
            <span className="mh-muted" style={{ fontSize: 11.5 }}>
              {t.brandSubtitle}
            </span>
          </div>
        </div>

        <div className="mh-row" style={{ gap: 8, minWidth: 0 }}>
          {/* Mehan Boiled-Sweet Accent Swatches (desktop) */}
          <div
            className="mh-row ms-hide-mobile"
            style={{ gap: 6, padding: "2px 6px" }}
            aria-label="Accent color"
          >
            {ACCENT_SWATCHES.map((sw) => (
              <ColorSwatch
                key={sw.id}
                color={sw.hex}
                label={`Accent: ${sw.label}`}
                selected={accent === sw.id}
                onSelect={() => setAccent(sw.id)}
                testId={`accent-swatch-${sw.id}`}
              />
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setNewFilmOpen(true)}
            data-testid="new-film-btn"
          >
            <Plus size={14} />
            <span>{t.topbar.newFilm}</span>
          </Button>

          {scene ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={isExportingMp4}
              onClick={() => void exportMp4InBrowser()}
              data-testid="export-mp4-btn"
            >
              <Download size={14} />
              <span>
                {isExportingMp4
                  ? t.topbar.exportingMp4(exportProgressPct)
                  : t.topbar.exportMp4}
              </span>
            </Button>
          ) : null}

          <Segmented
            ariaLabel="Language"
            value={locale}
            onChange={setLocale}
            testIdPrefix="locale"
            options={[
              { value: "en", label: "EN" },
              { value: "id", label: "ID" },
            ]}
          />
          <Segmented
            ariaLabel="Theme"
            value={theme}
            onChange={setTheme}
            testIdPrefix="theme"
            options={[
              { value: "light", label: t.topbar.light },
              { value: "dark", label: t.topbar.dark },
            ]}
          />
        </div>
      </header>

      {isExportingMp4 ? (
        <div className="mh-progress" style={{ borderRadius: 0, height: 4 }}>
          <div
            className="mh-progress-fill"
            style={{ width: `${exportProgressPct}%` }}
            data-testid="mp4-export-progress"
          />
        </div>
      ) : null}

      <div
        style={{
          width: "100%",
          maxWidth: 1380,
          margin: "0 auto",
          padding: "12px 16px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          minWidth: 0,
        }}
      >
        <Tabs
          tabs={tabItems}
          activeId={activeTab}
          onSelect={setActiveTab}
          ariaLabel="Studio Navigation"
        />

        {activeTab === "studio" ? <StudioTab /> : null}
        {activeTab === "films" ? <FilmsTab /> : null}
        {activeTab === "styles-brand" ? <StylesBrandTab /> : null}
        {activeTab === "guides" ? <GuidesTab /> : null}
        {activeTab === "settings" ? <SettingsTab /> : null}
      </div>

      <ByoaiDrawer />

      <Dialog
        open={newFilmOpen}
        title={locale === "id" ? "Buat Film Pendek 3D Baru" : "Create New 3D Short Film"}
        closeLabel={locale === "id" ? "Tutup" : "Close"}
        onClose={() => setNewFilmOpen(false)}
      >
        <label className="mh-field">
          <span className="mh-label">
            {locale === "id" ? "Judul / Slug Episode" : "Episode Slug"}
          </span>
          <input
            type="text"
            className="mh-input"
            placeholder="e.g. newton-apple-drop"
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            data-testid="new-film-slug-input"
          />
        </label>

        <label className="mh-field">
          <span className="mh-label">
            {locale === "id" ? "Gaya Visual Awal" : "Visual Style Pack"}
          </span>
          <select
            className="mh-select"
            value={newStyleId}
            onChange={(e) => setNewStyleId(e.target.value)}
            data-testid="new-film-style-select"
          >
            {(stylePacks.length > 0
              ? stylePacks
              : [
                  { id: "cinema-3d", titleEn: "Tactical 3D Cinema", titleId: "Sinema 3D Taktis" },
                  { id: "ink-storybook", titleEn: "Ink & Painted Storybook", titleId: "Buku Cerita Tinta" },
                  { id: "pixel-diorama", titleEn: "Crisp Pixel-3D Diorama", titleId: "Diorama Piksel-3D" },
                  { id: "whitebox-lab", titleEn: "Crash-Test Whitebox", titleId: "Whitebox Uji Tabrak" },
                ]
            ).map((sp) => (
              <option key={sp.id} value={sp.id}>
                {locale === "id" ? sp.titleId : sp.titleEn}
              </option>
            ))}
          </select>
        </label>

        <label className="mh-field">
          <span className="mh-label">
            {locale === "id"
              ? "Ide Cerita (1–2 kalimat)"
              : "Story Idea (1–2 plain sentences)"}
          </span>
          <textarea
            className="mh-textarea"
            rows={3}
            placeholder={
              locale === "id"
                ? "Contoh: Mengapa mobil GTA IV miring tajam saat menikung cepat? Suspensi 15 N/mm memindahkan beban ke ban luar."
                : "Example: Why did Galileo drop two spheres of unequal mass? Gravity accelerates both at 9.8 meters per second squared."
            }
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            data-testid="new-film-prompt-input"
          />
        </label>

        <div className="mh-between">
          <Button variant="ghost" onClick={() => setNewFilmOpen(false)}>
            {locale === "id" ? "Batal" : "Cancel"}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              void createNewEpisode({
                slug: newSlug,
                prompt:
                  newPrompt.trim() ||
                  "In [[1687|sixteen eighty seven]] one falling apple unified earthly gravity and planetary orbits.",
                styleId: newStyleId,
              });
              setNewSlug("");
              setNewPrompt("");
            }}
            data-testid="new-film-create-submit"
          >
            <Clapperboard size={15} />
            <span>{locale === "id" ? "Rakit Panggung 3D" : "Stage 3D Film"}</span>
          </Button>
        </div>
      </Dialog>

      {toastMessage ? (
        <div className="mh-toast-stack" role="status" aria-live="polite">
          <div className="mh-toast" data-testid="studio-toast">
            {toastMessage}
          </div>
        </div>
      ) : null}
    </div>
  );
}
