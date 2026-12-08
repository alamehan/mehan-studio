import {
  AspectRatioGlyph,
  Button,
  ChoiceTiles,
  Collapsible,
  Dialog,
  ensureStudioCraftCss,
  IconButton,
  Kbd,
  MehanStudioMark,
  PropertyRow,
  Segmented,
  Select,
  StyleSchematicGlyph,
  Tabs,
  Textarea,
  TextField,
} from "@mehan-studio/ui";
import {
  Box,
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  Info,
  Moon,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { STUDIO_COPY } from "./i18n/copy.js";
import type { AssetAssemblyPolicy, CaptionStyle, SceneDocumentV1 } from "@mehan-studio/schema";
import {
  type CastModeChoice,
  type PromptDurationTarget,
  type StudioTabId,
  useStudioStore,
} from "./store/studioStore.js";
import { StudioTab } from "./tabs/StudioTab.js";

const FilmsTab = lazy(async () => ({
  default: (await import("./tabs/FilmsTab.js")).FilmsTab,
}));
const AssetsTab = lazy(async () => ({
  default: (await import("./tabs/AssetsTab.js")).AssetsTab,
}));
const StylesBrandTab = lazy(async () => ({
  default: (await import("./tabs/StylesBrandTab.js")).StylesBrandTab,
}));
const SettingsTab = lazy(async () => ({
  default: (await import("./tabs/SettingsTab.js")).SettingsTab,
}));
const ByoaiDrawer = lazy(async () => ({
  default: (await import("./handoff/ByoaiDrawer.js")).ByoaiDrawer,
}));
const Sand3dLibraryDrawer = lazy(async () => ({
  default: (await import("./library/Sand3dLibraryDrawer.js")).Sand3dLibraryDrawer,
}));

export function App() {
  ensureStudioCraftCss();

  const locale = useStudioStore((s) => s.locale);
  const setLocale = useStudioStore((s) => s.setLocale);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const loadState = useStudioStore((s) => s.loadState);
  const scene = useStudioStore((s) => s.scene);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const newFilmOpen = useStudioStore((s) => s.newFilmOpen);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const byoaiOpen = useStudioStore((s) => s.byoaiOpen);
  const sand3dOpen = useStudioStore((s) => s.sand3dOpen);
  const createNewEpisode = useStudioStore((s) => s.createNewEpisode);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const channelBrand = useStudioStore((s) => s.channelBrand);
  const toastMessage = useStudioStore((s) => s.toastMessage);
  const showToast = useStudioStore((s) => s.showToast);
  const serverBuildMismatch = useStudioStore((s) => s.serverBuildMismatch);

  const [newSlug, setNewSlug] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [newStyleId, setNewStyleId] = useState("cinema-3d");
  const [newFormat, setNewFormat] = useState<"9:16" | "16:9" | "1:1">("9:16");
  const [newDurationTarget, setNewDurationTarget] = useState<PromptDurationTarget>("short15s");
  const [newAssetPolicy, setNewAssetPolicy] = useState<AssetAssemblyPolicy>("smart_hybrid");
  const [newCastMode, setNewCastMode] = useState<CastModeChoice>("stickman");
  const [newEpisodeLang, setNewEpisodeLang] = useState<"en" | "id">("en");
  const [newLightMood, setNewLightMood] = useState<
    "auto" | SceneDocumentV1["environment"]["lightMood"]
  >("auto");
  const [newCaptionStyle, setNewCaptionStyle] = useState<CaptionStyle>("auto");
  const [creatingFilm, setCreatingFilm] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    setNewEpisodeLang(locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = useStudioStore.getState().theme;
    document.documentElement.style.colorScheme = useStudioStore.getState().theme;
    delete document.documentElement.dataset.accent;
    delete document.documentElement.dataset.atmosphere;
    document.documentElement.lang = useStudioStore.getState().locale;
    const initialSlug =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("slug")?.trim() || undefined
        : undefined;
    void loadState(initialSlug);
  }, [loadState]);

  useEffect(() => {
    if (channelBrand?.defaultCanvasFormat) {
      setNewFormat(channelBrand.defaultCanvasFormat);
    }
    if (channelBrand?.defaultStyleId) {
      setNewStyleId(channelBrand.defaultStyleId);
    }
    if (channelBrand?.defaultAssetPolicy) {
      setNewAssetPolicy(channelBrand.defaultAssetPolicy);
    }
  }, [channelBrand]);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timer = setTimeout(() => showToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toastMessage, showToast]);

  const t = STUDIO_COPY[locale];

  const tabItems: readonly { id: StudioTabId; label: string; icon: ReactNode }[] = [
    { id: "studio", label: t.tabs.studio, icon: <Clapperboard size={14} /> },
    { id: "films", label: t.tabs.films, icon: <Film size={14} /> },
    { id: "assets", label: t.tabs.assets, icon: <Box size={14} /> },
    { id: "styles-brand", label: t.tabs.stylesBrand, icon: <Palette size={14} /> },
    { id: "settings", label: t.tabs.settings, icon: <SlidersHorizontal size={14} /> },
  ];

  const availableStyles =
    stylePacks.length > 0
      ? stylePacks
      : [
          { id: "cinema-3d", titleEn: "Tactical 3D Cinema", titleId: "Sinema 3D Taktis" },
          { id: "illustrated-2d", titleEn: "Illustrated 2.5D", titleId: "Ilustrasi 2.5D" },
          { id: "ink-storybook", titleEn: "Ink & Painted Storybook", titleId: "Buku Cerita Tinta" },
          { id: "pixel-diorama", titleEn: "Crisp Pixel-3D Diorama", titleId: "Diorama Piksel-3D" },
          { id: "whitebox-lab", titleEn: "Crash-Test Whitebox", titleId: "Whitebox Uji Tabrak" },
        ];

  return (
    <div className="ms-app">
      <header className="ms-topbar">
        <div className="ms-topbar-left">
          <button
            type="button"
            className="ms-brand-link"
            onClick={() => setActiveTab("studio")}
            aria-label="Mehan Studio"
          >
            <MehanStudioMark size={30} />
            <span className="ms-brand-name">Mehan Studio</span>
          </button>
        </div>

        <nav className="ms-topbar-nav" aria-label="Primary Rooms">
          <Tabs
            tabs={tabItems}
            activeId={activeTab}
            onSelect={setActiveTab}
            ariaLabel="Studio Navigation"
          />
        </nav>

        <div className="ms-topbar-right">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setNewFilmOpen(true)}
            aria-label={t.topbar.newFilm}
            title={t.topbar.newFilm}
            data-testid="new-film-btn"
          >
            <Plus size={14} />
            <span className="ms-hide-mobile">{t.topbar.newFilm}</span>
          </Button>

          {scene ? (
            <Button
              variant="primary"
              size="sm"
              disabled={isExportingMp4}
              onClick={() => void exportMp4InBrowser()}
              aria-label={t.topbar.exportMp4}
              title={t.topbar.exportMp4}
              data-testid="export-mp4-btn"
            >
              <Download size={14} />
              <span className="ms-hide-mobile">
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
              { value: "light", label: <Sun size={14} />, ariaLabel: t.topbar.light },
              { value: "dark", label: <Moon size={14} />, ariaLabel: t.topbar.dark },
            ]}
          />

          <IconButton
            ariaLabel={t.topbar.infoAria}
            onClick={() => setInfoOpen(true)}
            className="ms-hide-mobile"
            data-testid="studio-info-btn"
          >
            <Info size={15} />
          </IconButton>
        </div>
      </header>

      {serverBuildMismatch ? (
        <div
          style={{
            padding: "6px 14px",
            background: "var(--mds-warning-soft, #fef3c7)",
            color: "var(--mds-warning-text, #92400e)",
            fontSize: 12,
            fontWeight: 600,
            textAlign: "center",
          }}
          data-testid="server-build-mismatch-banner"
        >
          {locale === "id"
            ? "Server lokal diperbarui di disk — jalankan ulang pnpm mstudio dev di terminal agar jalur audio & vault aset terbaru aktif penuh (mode cadangan browser aktif)."
            : "Local Studio server was updated on disk — restart pnpm mstudio dev in your terminal to activate the latest audio & asset vault server routes (browser fallback active)."}
        </div>
      ) : null}

      {isExportingMp4 ? (
        <div className="ms-progress-bar">
          <div
            className="ms-progress-fill"
            style={{ width: `${exportProgressPct}%` }}
            data-testid="mp4-export-progress"
          />
        </div>
      ) : null}

      {activeTab === "studio" ? (
        <StudioTab />
      ) : (
        <main className="ms-page-scroll">
          <div className="ms-page-inner">
            <Suspense fallback={null}>
              {activeTab === "films" ? <FilmsTab /> : null}
              {activeTab === "assets" ? <AssetsTab /> : null}
              {activeTab === "styles-brand" ? <StylesBrandTab /> : null}
              {activeTab === "settings" ? <SettingsTab /> : null}
            </Suspense>
          </div>
        </main>
      )}

      {byoaiOpen ? (
        <Suspense fallback={null}>
          <ByoaiDrawer />
        </Suspense>
      ) : null}
      {sand3dOpen ? (
        <Suspense fallback={null}>
          <Sand3dLibraryDrawer />
        </Suspense>
      ) : null}

      <Dialog
        open={newFilmOpen}
        title={t.newFilmModal.title}
        closeLabel={t.byoai.closeBtn}
        onClose={() => setNewFilmOpen(false)}
        testId="new-film-dialog"
      >
        <div className="ms-field">
          <span className="ms-label">{t.newFilmModal.quickBriefLabel}</span>
          <div className="ms-quick-chips">
            {t.newFilmModal.starters.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`ms-chip ${newSlug === st.slug ? "is-active" : ""}`}
                onClick={() => {
                  setNewSlug(st.slug);
                  setNewStyleId(st.styleId);
                  setNewPrompt(st.prompt);
                  setNewDurationTarget(st.durationTarget ?? "short15s");
                  if (st.canvasFormat) {
                    setNewFormat(st.canvasFormat);
                  }
                  setNewCastMode(st.castMode ?? "stickman");
                  setNewLightMood((st.lightMood as typeof newLightMood | undefined) ?? "auto");
                  setNewCaptionStyle(st.captionStyle ?? "auto");
                }}
              >
                <Sparkles size={11} />
                <span>{st.label}</span>
              </button>
            ))}
          </div>
        </div>

        <TextField
          label={t.newFilmModal.slugLabel}
          placeholder={t.newFilmModal.slugPlaceholder}
          value={newSlug}
          onChange={(e) => setNewSlug(e.target.value)}
          testId="new-film-slug-input"
        />

        <div className="ms-field">
          <span className="ms-label">{t.newFilmModal.styleLabel}</span>
          <ChoiceTiles
            ariaLabel={t.newFilmModal.styleLabel}
            columns={2}
            value={newStyleId}
            onChange={setNewStyleId}
            testIdPrefix="new-film-style"
            items={availableStyles.map((sp) => ({
              value: sp.id,
              label: locale === "id" ? sp.titleId : sp.titleEn,
              glyph: <StyleSchematicGlyph styleId={sp.id} />,
            }))}
          />
        </div>

        <div className="ms-field">
          <span className="ms-label">{t.newFilmModal.formatLabel}</span>
          <ChoiceTiles<"9:16" | "16:9" | "1:1">
            ariaLabel={t.newFilmModal.formatLabel}
            columns={3}
            inline
            value={newFormat}
            onChange={setNewFormat}
            testIdPrefix="new-film-format"
            items={[
              { value: "9:16", label: "9:16 Shorts", glyph: <AspectRatioGlyph ratio="9:16" /> },
              { value: "16:9", label: "16:9 Cinema", glyph: <AspectRatioGlyph ratio="16:9" /> },
              { value: "1:1", label: "1:1 Square", glyph: <AspectRatioGlyph ratio="1:1" /> },
            ]}
          />
        </div>

        <div className="ms-field">
          <span className="ms-label">
            {locale === "id" ? "Skala Cerita & Adegan" : "Story Scope & Scenes"}
          </span>
          <Segmented<PromptDurationTarget>
            ariaLabel="Story Scope"
            value={newDurationTarget}
            onChange={setNewDurationTarget}
            testIdPrefix="new-film-duration"
            options={[
              {
                value: "short15s",
                label: locale === "id" ? "Singkat (~15d)" : "Short (~15s)",
              },
              {
                value: "standard",
                label: locale === "id" ? "3 Adegan (~35d)" : "3 Scenes (~35s)",
              },
              {
                value: "full60s",
                label: locale === "id" ? "Cerita Utuh (~1m)" : "Full Story (~1m)",
              },
            ]}
          />
        </div>

        <div className="ms-field">
          <span className="ms-label">
            {locale === "id" ? "Mode Pemeran Panggung" : "Stage Cast Mode"}
          </span>
          <Segmented<CastModeChoice>
            ariaLabel={locale === "id" ? "Mode Pemeran Panggung" : "Stage Cast Mode"}
            value={newCastMode}
            onChange={setNewCastMode}
            testIdPrefix="new-film-cast-mode"
            options={[
              { value: "stickman", label: "Stickman 3D" },
              { value: "mannequin", label: locale === "id" ? "Manekin" : "Mannequin" },
              {
                value: "object_only",
                label: locale === "id" ? "Sinema Objek" : "Object-Only",
              },
            ]}
          />
        </div>

        <div className="ms-field">
          <span className="ms-label">{t.assetPolicies.label}</span>
          <Segmented<AssetAssemblyPolicy>
            ariaLabel={t.assetPolicies.label}
            value={newAssetPolicy}
            onChange={setNewAssetPolicy}
            testIdPrefix="new-film-asset-policy"
            options={[
              { value: "local_only", label: t.assetPolicies.localOnlyLabel },
              { value: "smart_hybrid", label: t.assetPolicies.smartHybridLabel },
              { value: "custom_code", label: t.assetPolicies.customCodeLabel },
            ]}
          />
          <span
            className="ms-help"
            style={{
              color:
                newAssetPolicy === "custom_code"
                  ? "var(--mds-warning-text, #b45309)"
                  : "var(--mds-ink-2)",
            }}
          >
            {newAssetPolicy === "local_only"
              ? t.assetPolicies.localOnlyDesc
              : newAssetPolicy === "custom_code"
                ? t.assetPolicies.customCodeWarn
                : t.assetPolicies.smartHybridDesc}
          </span>
        </div>

        <Collapsible
          title={
            locale === "id"
              ? "Rincian Sutradara (Bahasa Suara, Cahaya & Subtitel)"
              : "Director Details (Voice Language, Light & Subtitles)"
          }
          testId="new-film-director-details"
        >
          <PropertyRow label={locale === "id" ? "Suara" : "Voice"}>
            <Segmented<"en" | "id">
              ariaLabel={locale === "id" ? "Bahasa Suara" : "Voice Language"}
              value={newEpisodeLang}
              onChange={setNewEpisodeLang}
              testIdPrefix="new-film-lang"
              options={[
                { value: "en", label: "English" },
                { value: "id", label: "Indonesia" },
              ]}
            />
          </PropertyRow>

          <PropertyRow label={locale === "id" ? "Cahaya" : "Lighting"}>
            <Select
              compact
              ariaLabel={locale === "id" ? "Suasana Cahaya" : "Light Mood"}
              value={newLightMood}
              onChange={(val) => setNewLightMood(val as typeof newLightMood)}
              options={[
                { value: "auto", label: locale === "id" ? "Otomatis (Sesuai Cerita)" : "Auto (Match Story)" },
                { value: "golden_hour", label: locale === "id" ? "Senja Emas" : "Golden Hour" },
                { value: "daylight", label: locale === "id" ? "Siang Cerah" : "Daylight" },
                { value: "dusk", label: locale === "id" ? "Petang Dalam" : "Deep Dusk" },
                { value: "practical_night", label: locale === "id" ? "Malam Hangat" : "Warm Night" },
                { value: "tense_lab", label: locale === "id" ? "Lab Dramatis" : "Tense Lab" },
              ]}
              testId="new-film-light-mood-select"
            />
          </PropertyRow>

          <PropertyRow label={locale === "id" ? "Subtitel" : "Subtitles"}>
            <Select
              compact
              ariaLabel={locale === "id" ? "Gaya Subtitel" : "Subtitle Style"}
              value={newCaptionStyle}
              onChange={(val) => setNewCaptionStyle(val as CaptionStyle)}
              options={[
                { value: "auto", label: locale === "id" ? "Otomatis (16:9 Sinema / 9:16 Shorts)" : "Auto (16:9 Cinema / 9:16 Shorts)" },
                { value: "cinema_clean", label: locale === "id" ? "Sinema Bersih" : "Clean Cinema" },
                { value: "karaoke_pill", label: locale === "id" ? "Shorts Karaoke" : "Shorts Karaoke" },
                { value: "none", label: locale === "id" ? "Tanpa Subtitel" : "No Subtitles" },
              ]}
              testId="new-film-caption-style-select"
            />
          </PropertyRow>
        </Collapsible>

        <Textarea
          label={t.newFilmModal.promptLabel}
          rows={3}
          placeholder={t.newFilmModal.promptPlaceholder}
          value={newPrompt}
          onChange={(e) => setNewPrompt(e.target.value)}
          testId="new-film-prompt-input"
        />

        <ol className="ms-crew-steps" data-testid="new-film-pipeline-preview">
          {t.crew.steps.map((stepLabel) => (
            <li key={stepLabel} className="ms-crew-step is-active">
              <span>{stepLabel}</span>
            </li>
          ))}
        </ol>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <Button variant="ghost" onClick={() => setNewFilmOpen(false)}>
            {t.newFilmModal.cancelBtn}
          </Button>
          <Button
            variant="primary"
            disabled={creatingFilm}
            onClick={async () => {
              if (creatingFilm) return;
              setCreatingFilm(true);
              try {
                await createNewEpisode({
                  slug: newSlug,
                  prompt:
                    newPrompt.trim() ||
                    (locale === "id"
                      ? "Pagi hari di kamar, Raka membuka pintu kayu lalu melangkah memulai perjalanan baru."
                      : "In a quiet morning room, Milo opens the wooden door and steps out toward a new horizon."),
                  styleId: newStyleId,
                  canvasFormat: newFormat,
                  durationTarget: newDurationTarget,
                  assetPolicy: newAssetPolicy,
                  castMode: newCastMode,
                  episodeLang: newEpisodeLang,
                  ...(newLightMood !== "auto" ? { lightMood: newLightMood } : {}),
                  captionStyle: newCaptionStyle,
                });
                setNewSlug("");
                setNewPrompt("");
              } finally {
                setCreatingFilm(false);
              }
            }}
            data-testid="new-film-create-submit"
          >
            <Clapperboard size={15} />
            <span>
              {creatingFilm
                ? locale === "id"
                  ? "Menyusun & Mengisi Suara..."
                  : "Staging & Voicing..."
                : t.newFilmModal.submitBtn}
            </span>
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={infoOpen}
        title={t.topbar.infoTitle}
        closeLabel={t.byoai.closeBtn}
        onClose={() => setInfoOpen(false)}
        testId="studio-info-dialog"
      >
        <p style={{ margin: 0, color: "var(--mds-ink-2)", lineHeight: 1.55 }}>
          {t.topbar.infoTagline}
        </p>
        <div className="ms-tray-group">
          <span className="ms-eyebrow">{t.topbar.shortcutsTitle}</span>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{locale === "id" ? "Putar / Jeda Panggung" : "Play / Pause Stage"}</span>
            <Kbd>Space</Kbd>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{locale === "id" ? "Mode Panggung Fokus" : "Focus Cinema Stage"}</span>
            <Kbd>Ctrl + \</Kbd>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{locale === "id" ? "Tutup Panel / Dialog" : "Close Dialog or Drawer"}</span>
            <Kbd>Esc</Kbd>
          </div>
        </div>

        <div className="ms-tray-group" style={{ marginTop: 4 }}>
          <span className="ms-eyebrow">{t.guides.heading}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {t.guides.cards.map((card) => (
              <div
                key={card.badge}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--mds-line, rgba(148,163,184,0.22))",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <span className="ms-badge is-primary" style={{ alignSelf: "flex-start" }}>
                  {card.badge}
                </span>
                <strong style={{ fontSize: 13 }}>{card.title}</strong>
                <p style={{ margin: 0, fontSize: 12, color: "var(--mds-ink-2)", lineHeight: 1.45 }}>
                  {card.body}
                </p>
                {card.showDirectoryLink ? (
                  <a
                    href="https://airace.lol"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "var(--mds-primary-text)",
                      textDecoration: "none",
                    }}
                  >
                    <span>{t.guides.freeAiDirectoryLabel}</span>
                    <ExternalLink size={11} />
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </Dialog>

      {toastMessage ? (
        <div className="ms-toast-stack" role="status" aria-live="polite">
          <div className="ms-toast" data-testid="studio-toast">
            {toastMessage}
          </div>
        </div>
      ) : null}
    </div>
  );
}
