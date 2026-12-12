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
  type AssetAssemblyPolicy,
  type CaptionStyle,
  ChannelBrandSchema,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import {
  Box,
  Clapperboard,
  Cpu,
  Download,
  FileJson,
  Home,
  Info,
  Lock,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Upload,
  Workflow,
} from "lucide-react";
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { getDeviceProfile } from "./device/deviceProfiler.js";
import { isStaticWebStudioMode } from "./security/studioRpcClient.js";
import { STUDIO_COPY } from "./i18n/copy.js";
import {
  type CastModeChoice,
  type PromptDurationTarget,
  type StudioTabId,
  useStudioStore,
} from "./store/studioStore.js";
import { AssetsTab } from "./tabs/AssetsTab.js";
import { BRAND_COPY } from "./i18n/brandCopy.js";
import { useSettingsStore } from "./settings/studioSettings.js";
import { DirectorsDesk } from "./tabs/DirectorsDesk.js";
import { HomeScreen } from "./tabs/HomeScreen.js";
import { SettingsScreen } from "./tabs/SettingsScreen.js";
import { DESK_COPY } from "./i18n/deskCopy.js";
import { formatHumanEpisodeName, StudioTab } from "./tabs/StudioTab.js";
import { downloadProjectFile } from "./storage/projectFileActions.js";
import { a11y } from "./i18n/a11yCopy.js";

const AnywherePanel = lazy(async () => ({ default: (await import("./storage/AnywherePanel.js")).AnywherePanel }));

export function App() {
  ensureStudioCraftCss();

  const locale = useStudioStore((s) => s.locale);
  const setLocale = useStudioStore((s) => s.setLocale);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setDeskFocus = useStudioStore((s) => s.setDeskFocus);
  const loadState = useStudioStore((s) => s.loadState);
  const deviceProfile = useStudioStore((s) => s.deviceProfile);
  const applyDeviceProfile = useStudioStore((s) => s.applyDeviceProfile);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const cancelMp4Export = useStudioStore((s) => s.cancelMp4Export);
  const newFilmOpen = useStudioStore((s) => s.newFilmOpen);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const openJsonHandover = useStudioStore((s) => s.openJsonHandover);
  const createNewEpisode = useStudioStore((s) => s.createNewEpisode);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const channelBrand = useStudioStore((s) => s.channelBrand);
  const saveChannelBrand = useStudioStore((s) => s.saveChannelBrand);
  const sand3dPackStats = useStudioStore((s) => s.sand3dPackStats);
  const sand3dTargetPropId = useStudioStore((s) => s.sand3dTargetPropId);
  const closeSand3dLibrary = useStudioStore((s) => s.closeSand3dLibrary);
  const agyStatus = useStudioStore((s) => s.agyStatus);
  const toastMessage = useStudioStore((s) => s.toastMessage);
  const showToast = useStudioStore((s) => s.showToast);
  const serverBuildMismatch = useStudioStore((s) => s.serverBuildMismatch);

  const [newSlug, setNewSlug] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [newStyleId, setNewStyleId] = useState("cinema-3d");
  const [newFormat, setNewFormat] = useState<"9:16" | "16:9" | "1:1">("16:9");
  const [newDurationTarget, setNewDurationTarget] = useState<PromptDurationTarget>("full60s");
  const [newCastMode, setNewCastMode] = useState<CastModeChoice>("alamehan");
  const [newEpisodeLang, setNewEpisodeLang] = useState<"en" | "id">("en");
  const [newLightMood, setNewLightMood] = useState<
    "auto" | SceneDocumentV1["environment"]["lightMood"]
  >("auto");
  const [newCaptionStyle, setNewCaptionStyle] = useState<CaptionStyle>("auto");
  const [newAssetPolicy, setNewAssetPolicy] = useState<AssetAssemblyPolicy>("smart_hybrid");
  const [creatingFilm, setCreatingFilm] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [brandNameDraft, setBrandNameDraft] = useState("Mehan Studio");
  const [brandWatermarkDraft, setBrandWatermarkDraft] = useState("@mehanstudio");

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
    void useSettingsStore.getState().hydrate();
  }, [loadState]);

  useEffect(() => {
    // Profile after first paint so the short GPU benchmark never delays the UI.
    const timer = window.setTimeout(() => {
      void getDeviceProfile({ onPreviewReady: applyDeviceProfile })
        .then(applyDeviceProfile)
        .catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [applyDeviceProfile]);

  useEffect(() => {
    if (channelBrand) {
      setBrandNameDraft(channelBrand.channelName || "Mehan Studio");
      setBrandWatermarkDraft(channelBrand.watermarkHandle ?? "@mehanstudio");
      if (channelBrand.defaultCanvasFormat) {
        setNewFormat(channelBrand.defaultCanvasFormat);
      }
      if (channelBrand.defaultStyleId) {
        setNewStyleId(channelBrand.defaultStyleId);
      }
    }
  }, [channelBrand]);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timer = setTimeout(() => showToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toastMessage, showToast]);

  const isId = locale === "id";
  const t = STUDIO_COPY[locale];

  const tabItems: readonly { id: StudioTabId; label: string; icon: ReactNode }[] = [
    { id: "home", label: BRAND_COPY[locale].nav.home, icon: <Home size={14} /> },
    {
      id: "pipeline",
      label: DESK_COPY[locale].tab,
      icon: <Workflow size={14} />,
    },
    { id: "studio", label: t.tabs.studio, icon: <Clapperboard size={14} /> },
    {
      id: "assets",
      label: isId ? "Pustaka Aset" : "Asset Library",
      icon: <Box size={14} />,
    },
  ];

  const availableStyles = (
    stylePacks.length > 0
      ? stylePacks
      : [
          { id: "cinema-3d", titleEn: "Tactical 3D Cinema", titleId: "Sinema 3D Taktis" },
          { id: "illustrated-2d", titleEn: "Illustrated 2.5D", titleId: "Ilustrasi 2.5D" },
          { id: "ink-storybook", titleEn: "Ink & Painted Storybook", titleId: "Buku Cerita Tinta" },
          { id: "pixel-diorama", titleEn: "Crisp Pixel-3D Diorama", titleId: "Diorama Piksel-3D" },
        ]
  ).filter((sp) => sp.id !== "whitebox-lab");

  const handleSaveBrand = async () => {
    const payload = ChannelBrandSchema.parse({
      ...(channelBrand ?? {
        schemaVersion: 1,
        defaultEpisodeLang: locale,
      }),
      channelName: brandNameDraft.trim() || "Mehan Studio",
      watermarkHandle: brandWatermarkDraft.trim() || undefined,
      defaultCanvasFormat: scene?.canvasFormat ?? channelBrand?.defaultCanvasFormat ?? "16:9",
      defaultStyleId: scene?.styleId ?? channelBrand?.defaultStyleId ?? "cinema-3d",
      defaultAssetPolicy: "smart_hybrid",
    });
    await saveChannelBrand(payload);
    showToast(isId ? "Identitas channel disimpan." : "Channel identity saved.");
  };

  const handleExportBrandJson = () => {
    const payload = ChannelBrandSchema.parse({
      ...(channelBrand ?? {
        schemaVersion: 1,
        defaultEpisodeLang: locale,
      }),
      channelName: brandNameDraft.trim() || "Mehan Studio",
      watermarkHandle: brandWatermarkDraft.trim() || undefined,
      defaultCanvasFormat: scene?.canvasFormat ?? channelBrand?.defaultCanvasFormat ?? "16:9",
      defaultStyleId: scene?.styleId ?? channelBrand?.defaultStyleId ?? "cinema-3d",
      defaultAssetPolicy: "smart_hybrid",
    });
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(payload.channelName || "mehan-studio")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")}.mehan-brand.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportProjectFile = async () => {
    if (!activeSlug) return;
    await downloadProjectFile(activeSlug, isId, showToast);
  };

  const handleImportProjectFile = () => {
    if (!isStaticWebStudioMode) {
      showToast(
        isId
          ? "Mode lokal: salin folder film ke workspace untuk mengimpor."
          : "Local mode: copy the film folder into your workspace to import it.",
      );
      return;
    }
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".mehan,.json";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      try {
        const { importStaticProjectFile } = await import("./security/browserStaticBackend.js");
        const res = await importStaticProjectFile(new Uint8Array(await file.arrayBuffer()));
        await loadState(res.slug);
        showToast(
          isId
            ? `Film "${res.slug}" diimpor (${res.importedAssets} aset baru).`
            : `Imported film "${res.slug}" (${res.importedAssets} new assets).`,
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    };
    picker.click();
  };

  const handleImportBrandJson = () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,application/json";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      try {
        const raw = await file.text();
        const parsed = ChannelBrandSchema.parse(JSON.parse(raw));
        setBrandNameDraft(parsed.channelName);
        setBrandWatermarkDraft(parsed.watermarkHandle ?? "@mehanstudio");
        await saveChannelBrand(parsed);
        showToast(t.stylesBrand.brandImportedToast);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    };
    picker.click();
  };

  return (
    <div className="ms-app">
      <header className="ms-topbar">
        <div className="ms-topbar-left">
          <button
            type="button"
            className="ms-brand-link"
            onClick={() => setActiveTab("home")}
            aria-label="Mehan Studio"
          >
            <MehanStudioMark size={28} />
            <span className="ms-brand-name">Mehan Studio</span>
          </button>

          {activeTab === "studio" ? (
            <>
              {episodes.length > 0 ? (
                <div style={{ width: 204, flexShrink: 0 }} className="ms-hide-mobile">
                  <Select
                    compact
                    ariaLabel={isId ? "Pilih Proyek Film" : "Switch Film Project"}
                    value={activeSlug}
                    onChange={(slug) => {
                      if (slug !== activeSlug) void loadState(slug);
                    }}
                    options={episodes.map((slug) => ({
                      value: slug,
                      label: formatHumanEpisodeName(
                        slug,
                        locale,
                        slug === activeSlug ? scene?.title : undefined,
                      ),
                    }))}
                    testId="project-switcher-select"
                  />
                </div>
              ) : null}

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
            </>
          ) : sand3dTargetPropId ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                closeSand3dLibrary();
                setActiveTab("studio");
              }}
              data-testid="topbar-cancel-swap-btn"
            >
              <span>
                {isId
                  ? `← Kembali ke Studio (Ganti ${sand3dTargetPropId})`
                  : `← Back to Studio (Replacing ${sand3dTargetPropId})`}
              </span>
            </Button>
          ) : null}
        </div>

        <nav className="ms-topbar-nav" aria-label={a11y("Primary Workspaces")}>
          <Tabs
            tabs={tabItems}
            activeId={activeTab}
            onSelect={setActiveTab}
            ariaLabel={a11y("Studio Navigation")}
          />
        </nav>

        <div className="ms-topbar-right">
          {activeTab === "studio" && scene ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => (isExportingMp4 ? cancelMp4Export() : void exportMp4InBrowser())}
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

          {/* On a phone, language and theme live in Settings; the top bar keeps room for the film's actions. */}
          <span className="ms-hide-mobile" style={{ display: "contents" }}>
          <Segmented
            ariaLabel={a11y("Language")}
            value={locale}
            onChange={setLocale}
            testIdPrefix="locale"
            options={[
              { value: "en", label: "EN" },
              { value: "id", label: "ID" },
            ]}
          />

          <Segmented
            ariaLabel={a11y("Theme")}
            value={theme}
            onChange={setTheme}
            testIdPrefix="theme"
            options={[
              { value: "light", label: <Sun size={14} />, ariaLabel: t.topbar.light },
              { value: "dark", label: <Moon size={14} />, ariaLabel: t.topbar.dark },
            ]}
          />
          </span>

          <IconButton
            ariaLabel={BRAND_COPY[locale].nav.settings}
            onClick={() => setActiveTab("settings")}
            data-testid="settings-btn"
          >
            <Settings size={15} />
          </IconButton>

          <IconButton
            ariaLabel={t.topbar.infoAria}
            onClick={() => setInfoOpen(true)}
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
            color: "var(--mds-warning, #92400e)",
            fontSize: 12,
            fontWeight: 600,
            textAlign: "center",
          }}
          data-testid="server-build-mismatch-banner"
        >
          {isId
            ? "Server lokal diperbarui di disk — jalankan ulang pnpm mstudio dev di terminal agar jalur audio & vault aset terbaru aktif penuh."
            : "Local Studio server was updated on disk — restart pnpm mstudio dev in your terminal to activate the latest audio & asset vault routes."}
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

      {activeTab === "home" ? (
        <HomeScreen onImport={handleImportProjectFile} />
      ) : activeTab === "settings" ? (
        <SettingsScreen onOpenInfo={() => setInfoOpen(true)} />
      ) : activeTab === "pipeline" ? (
        <DirectorsDesk onOpenInfo={() => setInfoOpen(true)} />
      ) : activeTab === "studio" ? (
        <StudioTab />
      ) : (
        <AssetsTab />
      )}

      <Dialog
        open={newFilmOpen}
        title={t.newFilmModal.title}
        closeLabel={t.common.closeBtn}
        onClose={() => setNewFilmOpen(false)}
        testId="new-film-dialog"
      >
        <div className="ms-field" style={{ gap: 8 }}>
          <Button
            variant="primary"
            onClick={() => {
              setNewFilmOpen(false);
              setActiveTab("pipeline");
              setDeskFocus("story");
            }}
            data-testid="new-film-open-desk"
          >
            <Workflow size={14} aria-hidden="true" />
            <span>{DESK_COPY[locale].frontDoor}</span>
          </Button>
          <span className="ms-help">{DESK_COPY[locale].frontDoorHelp}</span>
        </div>
        <div className="ms-section-divider" />
        <span className="ms-eyebrow">{DESK_COPY[locale].quickStart}</span>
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
                  setNewCastMode(
                    st.castMode === "object_only" ? "object_only" : "alamehan",
                  );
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

        <Textarea
          label={t.newFilmModal.promptLabel}
          rows={3}
          placeholder={t.newFilmModal.promptPlaceholder}
          value={newPrompt}
          onChange={(e) => setNewPrompt(e.target.value)}
          testId="new-film-prompt-input"
        />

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
            {isId ? "Durasi & Skala Adegan" : "Duration & Scene Scope"}
          </span>
          <Segmented<PromptDurationTarget>
            ariaLabel={a11y("Story Scope")}
            value={newDurationTarget}
            onChange={setNewDurationTarget}
            testIdPrefix="new-film-duration"
            options={[
              {
                value: "short15s",
                label: isId ? "Singkat (~15d)" : "Short (~15s)",
              },
              {
                value: "standard",
                label: isId ? "3 Adegan (~35d)" : "3 Scenes (~35s)",
              },
              {
                value: "full60s",
                label: isId ? "Cerita Utuh (~1m)" : "Full Story (~1m)",
              },
            ]}
          />
        </div>

        <div className="ms-field">
          <span className="ms-label">
            {isId ? "Mode Pemeran" : "Cast Mode"}
          </span>
          <Segmented<CastModeChoice>
            ariaLabel={isId ? "Mode Pemeran" : "Cast Mode"}
            value={newCastMode}
            onChange={setNewCastMode}
            testIdPrefix="new-film-cast-mode"
            options={[
              {
                value: "alamehan",
                label: isId ? "Alamehan & NPC" : "Alamehan & NPC",
              },
              {
                value: "object_only",
                label: isId ? "Sinema Objek" : "Object-Only",
              },
            ]}
          />
        </div>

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
              label: isId ? sp.titleId : sp.titleEn,
              glyph: <StyleSchematicGlyph styleId={sp.id} />,
            }))}
          />
        </div>

        <Collapsible
          title={
            isId
              ? "Opsi Lanjutan (Nama File, Suara, Cahaya, Subtitel & Impor JSON)"
              : "Advanced Options (Slug, Voice, Lighting, Subtitles & JSON Import)"
          }
          testId="new-film-director-details"
        >
          <TextField
            label={t.newFilmModal.slugLabel}
            placeholder={t.newFilmModal.slugPlaceholder}
            value={newSlug}
            onChange={(e) => setNewSlug(e.target.value)}
            testId="new-film-slug-input"
          />

          <PropertyRow label={isId ? "Suara" : "Voice"}>
            <Segmented<"en" | "id">
              ariaLabel={isId ? "Bahasa Suara" : "Voice Language"}
              value={newEpisodeLang}
              onChange={setNewEpisodeLang}
              testIdPrefix="new-film-lang"
              options={[
                { value: "en", label: "English" },
                { value: "id", label: "Indonesia" },
              ]}
            />
          </PropertyRow>

          <PropertyRow label={isId ? "Cahaya" : "Lighting"}>
            <Select
              compact
              ariaLabel={isId ? "Suasana Cahaya" : "Light Mood"}
              value={newLightMood}
              onChange={(val) => setNewLightMood(val as typeof newLightMood)}
              options={[
                { value: "auto", label: isId ? "Otomatis (Sesuai Cerita)" : "Auto (Match Story)" },
                { value: "golden_hour", label: isId ? "Senja Emas" : "Golden Hour" },
                { value: "daylight", label: isId ? "Siang Cerah" : "Daylight" },
                { value: "dusk", label: isId ? "Petang Dalam" : "Deep Dusk" },
                { value: "practical_night", label: isId ? "Malam Hangat" : "Warm Night" },
                { value: "tense_lab", label: isId ? "Lab Dramatis" : "Tense Lab" },
              ]}
              testId="new-film-light-mood-select"
            />
          </PropertyRow>

          <PropertyRow label={isId ? "Subtitel" : "Subtitles"}>
            <Select
              compact
              ariaLabel={isId ? "Gaya Subtitel" : "Subtitle Style"}
              value={newCaptionStyle}
              onChange={(val) => setNewCaptionStyle(val as CaptionStyle)}
              options={[
                { value: "auto", label: isId ? "Otomatis" : "Auto" },
                { value: "cinema_clean", label: isId ? "Sinema Bersih" : "Clean Cinema" },
                { value: "karaoke_pill", label: isId ? "Shorts Karaoke" : "Shorts Karaoke" },
                { value: "none", label: isId ? "Tanpa Subtitel" : "No Subtitles" },
              ]}
              testId="new-film-caption-style-select"
            />
          </PropertyRow>

          <PropertyRow label={t.assetPolicies.label}>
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
          </PropertyRow>

          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewFilmOpen(false);
                openJsonHandover();
              }}
              data-testid="modal-open-byoai-btn"
            >
              <FileJson size={13} />
              <span>{isId ? "Impor Naskah JSON Eksternal" : "Import External AI JSON"}</span>
            </Button>
          </div>
        </Collapsible>

        <ol className="ms-crew-steps" data-testid="new-film-pipeline-preview">
          {DESK_COPY[locale].steps.map((st, i) => (
            <li key={st.id} className="ms-crew-step is-active">
              <span>{`${i + 1}. ${st.title}`}</span>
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
                    (isId
                      ? "Di tepi danau senja, sebuah taman hidup tumbuh tenang lalu melangkah menuju cakrawala malam."
                      : "By a quiet golden lakeside, a forgotten craft awakens and journeys across the twilight horizon."),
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
                ? isId
                  ? "Merakit & Mengisi Suara..."
                  : "Staging & Voicing..."
                : t.newFilmModal.submitBtn}
            </span>
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={infoOpen}
        title={t.topbar.infoTitle}
        closeLabel={t.common.closeBtn}
        onClose={() => setInfoOpen(false)}
        testId="studio-info-dialog"
      >
        <p style={{ margin: 0, color: "var(--mds-ink-2)", lineHeight: 1.55 }}>
          {t.topbar.infoTagline}
        </p>

        <div className="ms-tray-group">
          <span className="ms-eyebrow">{t.topbar.shortcutsTitle}</span>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{isId ? "Putar / Jeda Panggung" : "Play / Pause Stage"}</span>
            <Kbd>Space</Kbd>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{isId ? "Tutup Panel / Dialog" : "Close Dialog or Drawer"}</span>
            <Kbd>Esc</Kbd>
          </div>
        </div>

        {isStaticWebStudioMode ? (
          <Suspense fallback={null}>
            <AnywherePanel isId={isId} />
          </Suspense>
        ) : null}

        <Collapsible
          title={
            isId
              ? "Identitas Channel & Status Sistem Lokal"
              : "Channel Identity & Local System Status"
          }
          testId="info-system-status-collapsible"
        >
          <TextField
            compact
            label={isId ? "Nama Channel" : "Channel Name"}
            value={brandNameDraft}
            onChange={(e) => setBrandNameDraft(e.target.value)}
            testId="info-brand-name-input"
          />
          <TextField
            compact
            label="Watermark"
            value={brandWatermarkDraft}
            onChange={(e) => setBrandWatermarkDraft(e.target.value)}
            testId="info-brand-watermark-input"
          />
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Button variant="primary" size="sm" onClick={() => void handleSaveBrand()}>
              <span>{isId ? "Simpan" : "Save"}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportBrandJson}>
              <Download size={13} />
              <span>{isId ? "Ekspor Brand" : "Export Brand"}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={handleImportBrandJson}>
              <Upload size={13} />
              <span>{isId ? "Impor Brand" : "Import Brand"}</span>
            </Button>
          </div>

          <div className="ms-section-divider" />

          <span className="ms-eyebrow">{isId ? "File Proyek (.mehan)" : "Project File (.mehan)"}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleExportProjectFile()}
              disabled={!activeSlug}
              data-testid="info-export-project"
            >
              <Download size={13} />
              <span>{isId ? "Ekspor Film" : "Export Film"}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={handleImportProjectFile} data-testid="info-import-project">
              <Upload size={13} />
              <span>{isId ? "Impor Film" : "Import Film"}</span>
            </Button>
          </div>

          <div className="ms-section-divider" />

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {isStaticWebStudioMode ? null : (
              <>
                <span className="ms-badge is-success">
                  <Lock size={11} />
                  <span>127.0.0.1 Localhost</span>
                </span>
                <span className="ms-badge is-primary">
                  <Cpu size={11} />
                  <span>
                    {agyStatus.connected
                      ? "Antigravity Bridge"
                      : isId
                        ? "Mesin Lokal Mandiri"
                        : "Standalone Local Engine"}
                  </span>
                </span>
              </>
            )}
            {deviceProfile ? (
              <span
                className="ms-badge is-primary"
                data-testid="info-device-profile"
                title={deviceProfile.reasons.join("\n")}
              >
                <span>
                  {isId ? "Perangkat" : "Device"}:{" "}
                  {deviceProfile.tier === "high"
                    ? isId
                      ? "Tinggi"
                      : "High"
                    : deviceProfile.tier === "medium"
                      ? isId
                        ? "Sedang"
                        : "Medium"
                      : isId
                        ? "Ringan"
                        : "Light"}{" "}
                  · {deviceProfile.encodersProbed ? (deviceProfile.finalExport.videoCodec?.toUpperCase() ?? "PNG") : "…"}
                </span>
              </span>
            ) : null}
            {sand3dPackStats && sand3dPackStats.totalAssets > 0 ? (
              <span className="ms-badge is-primary">
                <span>
                  Vault: {sand3dPackStats.totalAssets.toLocaleString()}{" "}
                  {isId ? "aset lokal" : "local assets"}
                </span>
              </span>
            ) : null}
          </div>
        </Collapsible>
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
