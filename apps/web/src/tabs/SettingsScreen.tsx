import {
  CAPTION_PRESET_IDS,
  CAPTION_PRESETS,
  type CaptionPresetId,
  computeCaptionChunks,
  getCanvasSafeZoneSpec,
  presetAnchorY,
  presetDisplayText,
  presetFontPx,
  renderHudCanvasAt,
  type WatermarkPosition,
} from "@mehan-studio/engine";
import { UPSTREAM_STEM_PACKS } from "@mehan-studio/assets-core";
import { EDGE_ID_VOICES, KOKORO_VOICES } from "@mehan-studio/pipeline/browser";
import type { EpisodeWordMap } from "@mehan-studio/schema";
import { cinema3dStylePack } from "@mehan-studio/styles";
import { Button, ColorSwatch, Segmented, Select, Slider, Switch, Tabs, TextField } from "@mehan-studio/ui";
import { Globe2, ImagePlus, KeyRound, RotateCcw, Trash2, Type } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AI_PROVIDERS, forgetAiKey, forgetVoiceKey, loadAiConnection, loadVoiceKey, maskKey, saveVoiceKey } from "../ai/aiProviders.js";
import { BRAND_COPY } from "../i18n/brandCopy.js";
import { DESK_COPY } from "../i18n/deskCopy.js";
import { characterLibrary } from "../settings/filmSetup.js";
import {
  type BrandKitSettings,
  brandFontsReady,
  brandOverlayFrom,
  type FilmAspect,
  type FilmLanguage,
  type FilmLength,
  useSettingsStore,
  type WatermarkSettings,
} from "../settings/studioSettings.js";
import { useStudioStore } from "../store/studioStore.js";

/** Colours a caption can take (content data the Owner picks from, not UI chrome). */
const CAPTION_COLOURS = [
  { css: "#ffffff", en: "White", id: "Putih" },
  { css: "#fde047", en: "Yellow", id: "Kuning" },
  { css: "#facc15", en: "Gold", id: "Emas" },
  { css: "#67e8f9", en: "Cyan", id: "Sian" },
  { css: "#f472b6", en: "Pink", id: "Merah muda" },
  { css: "#a3e635", en: "Lime", id: "Hijau limau" },
  { css: "#111827", en: "Ink", id: "Tinta" },
];
const HOUSE_FONTS = ["Bricolage Grotesque", "Figtree", "Fraunces", "Geist Mono"];
const POSITIONS: readonly WatermarkPosition[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
const STYLE_FALLBACK = [{ id: "cinema-3d", titleEn: "Cinema 3D", titleId: "Sinema 3D" }];

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = accept;
    picker.onchange = () => resolve(picker.files?.[0] ?? null);
    picker.click();
  });
}

type SettingsSection = "general" | "film" | "brand" | "voice" | "storage";

function Card(props: { id: string; title: string; help?: string; hidden?: boolean; children?: ReactNode }) {
  return (
    <section hidden={props.hidden} className="ms-desk-card" aria-labelledby={`${props.id}-title`} data-testid={props.id}>
      <div className="ms-desk-card-head">
        <h3 id={`${props.id}-title`} className="mh-h2">
          {props.title}
        </h3>
      </div>
      {props.help ? <p className="mh-muted">{props.help}</p> : null}
      {props.children}
    </section>
  );
}

const SAMPLE_WORDS = ["Why", "does", "ice", "float", "on", "water?"];

/** Live preview of the caption preset and watermark, drawn by the same code as the film. */
function BrandPreview({ aspect }: { aspect: FilmAspect }) {
  const settings = useSettingsStore((s) => s.settings);
  const logoImage = useSettingsStore((s) => s.logoImage);
  const logoDataUrl = useSettingsStore((s) => s.logoDataUrl);
  const ref = useRef<HTMLCanvasElement | null>(null);
  const overlay = useMemo(() => brandOverlayFrom(settings, logoImage, logoDataUrl ? String(logoDataUrl.length) : null), [settings, logoImage, logoDataUrl]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let stale = false;
    void brandFontsReady(overlay).then(() => {
      if (stale) return;
      const spec = getCanvasSafeZoneSpec(aspect);
      canvas.width = spec.widthPx;
      canvas.height = spec.heightPx;
      const words = SAMPLE_WORDS.map((display, index) => ({
        index,
        display,
        normalized: display.toLowerCase(),
        startSec: index * 0.3,
        endSec: index * 0.3 + 0.26,
      }));
      const wordMap = { episodeSlug: "preview", totalDurationSec: 2, beats: [{ beatId: "b01", startSec: 0, endSec: 1.8, words }] } as unknown as EpisodeWordMap;
      const preset = overlay?.caption;
      if (preset) ctx.font = `${preset.fontWeight} ${presetFontPx(preset, aspect)}px "${preset.fontFamily}", sans-serif`;
      const chunks = preset
        ? computeCaptionChunks(wordMap, {
            canvasFormat: aspect,
            fontFamily: preset.fontFamily,
            fontSizePx: presetFontPx(preset, aspect),
            maxWordsPerPill: preset.maxWords,
            anchorY: presetAnchorY(preset, spec),
            transformText: (t) => presetDisplayText(preset, t),
            measureTextPx: (str) => ctx.measureText(str).width,
          })
        : computeCaptionChunks(wordMap, { canvasFormat: aspect });
      renderHudCanvasAt({
        ctx2d: ctx,
        widthPx: spec.widthPx,
        heightPx: spec.heightPx,
        chunks,
        theme: cinema3dStylePack.captionTheme,
        canvasFormat: aspect,
        timeSec: 0.38,
        brand: overlay,
        durationSec: 0.5,
      });
    });
    return () => {
      stale = true;
    };
  }, [overlay, aspect]);

  const c = BRAND_COPY[useStudioStore((s) => s.locale)].settings;
  return (
    <figure className="ms-brand-preview" style={{ margin: 0, background: "linear-gradient(160deg, var(--mds-primary-soft), var(--mds-ink-3))" }}>
      <canvas ref={ref} role="img" aria-label={c.preview} data-testid="settings-brand-preview" />
    </figure>
  );
}

export function SettingsScreen({ onOpenInfo }: { onOpenInfo: () => void }) {
  const locale = useStudioStore((s) => s.locale);
  const theme = useStudioStore((s) => s.theme);
  const setLocale = useStudioStore((s) => s.setLocale);
  const setTheme = useStudioStore((s) => s.setTheme);
  const exportFps = useStudioStore((s) => s.exportFps);
  const setExportFps = useStudioStore((s) => s.setExportFps);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const bank = useStudioStore((s) => s.localAssetBank);
  const showToast = useStudioStore((s) => s.showToast);
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const reset = useSettingsStore((s) => s.reset);
  const fonts = useSettingsStore((s) => s.fonts);
  const addFont = useSettingsStore((s) => s.addFont);
  const removeFont = useSettingsStore((s) => s.removeFont);
  const logoDataUrl = useSettingsStore((s) => s.logoDataUrl);
  const setLogo = useSettingsStore((s) => s.setLogo);
  const b = BRAND_COPY[locale];
  const c = b.settings;
  const d = DESK_COPY[locale].setup;
  const isId = locale === "id";
  const [ai, setAi] = useState(() => loadAiConnection());
  const [voiceKey, setVoiceKey] = useState(() => loadVoiceKey());
  const [voiceKeyDraft, setVoiceKeyDraft] = useState("");
  const retryVoices = useStudioStore((s) => s.retryVoices);

  const brand = settings.brand;
  const cap = brand.caption;
  const wm = brand.watermark;
  const setBrand = (patch: Partial<BrandKitSettings>) => update((s) => ({ ...s, brand: { ...s.brand, ...patch } }));
  const setCaption = (patch: Partial<BrandKitSettings["caption"]>) => setBrand({ caption: { ...cap, ...patch } });
  const setWm = (patch: Partial<WatermarkSettings>) => setBrand({ watermark: { ...wm, ...patch } });
  const setDefaults = (patch: Partial<typeof settings.defaults>) => update((s) => ({ ...s, defaults: { ...s.defaults, ...patch } }));
  const styles = stylePacks.length > 0 ? stylePacks : STYLE_FALLBACK;
  const library = useMemo(() => characterLibrary(bank), [bank]);
  const fail = (err: unknown) => showToast(err instanceof Error ? err.message : String(err));
  const fontOptions = [...HOUSE_FONTS, ...fonts.map((f) => f.family)];
  const [section, setSection] = useState<SettingsSection>("general");

  return (
    <main className="ms-desk" data-testid="settings-screen" aria-labelledby="settings-title">
      <div className="ms-desk-inner">
        <header className="ms-desk-head">
          <h2 id="settings-title" className="mh-h1">
            {c.title}
          </h2>
          <p className="mh-muted">{c.lede}</p>
        </header>

        <Tabs<SettingsSection>
          ariaLabel={c.title}
          activeId={section}
          onSelect={setSection}
          testIdPrefix="settings-tab"
          tabs={[
            { id: "general", label: c.general },
            { id: "film", label: c.defaults },
            { id: "brand", label: c.brand },
            { id: "voice", label: isId ? "Suara & AI" : "Voice & AI" },
            { id: "storage", label: c.storage },
          ]}
        />

        <Card id="settings-general" title={c.general} hidden={section !== "general"}>
          <div className="ms-settings-grid">
            <div className="mh-field">
              <span className="mh-label">{c.language}</span>
              <Segmented
                ariaLabel={c.language}
                value={locale}
                onChange={setLocale}
                options={[
                  { value: "en", label: "English" },
                  { value: "id", label: "Indonesia" },
                ]}
                testIdPrefix="settings-locale"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.theme}</span>
              <Segmented
                ariaLabel={c.theme}
                value={theme}
                onChange={setTheme}
                options={[
                  { value: "light", label: c.light },
                  { value: "dark", label: c.dark },
                ]}
                testIdPrefix="settings-theme"
              />
            </div>
          </div>
        </Card>

        <Card id="settings-defaults" title={c.defaults} help={c.defaultsHelp} hidden={section !== "film"}>
          <div className="ms-settings-grid">
            <div className="mh-field">
              <span className="mh-label">{c.aspect}</span>
              <Segmented<FilmAspect>
                ariaLabel={c.aspect}
                value={settings.defaults.aspect}
                onChange={(aspect) => setDefaults({ aspect })}
                options={[
                  { value: "9:16", label: "9:16" },
                  { value: "16:9", label: "16:9" },
                  { value: "1:1", label: "1:1" },
                ]}
                testIdPrefix="settings-aspect"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.length}</span>
              <Select<FilmLength>
                ariaLabel={c.length}
                value={settings.defaults.length}
                onChange={(length) => setDefaults({ length })}
                options={(["test8s", "short15s", "standard", "full60s"] as const).map((v) => ({ value: v, label: b.lengths[v] }))}
                compact
                testId="settings-length"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.filmLanguage}</span>
              <Select<FilmLanguage>
                ariaLabel={c.filmLanguage}
                value={settings.defaults.language}
                onChange={(language) => setDefaults({ language })}
                options={[
                  { value: "auto", label: c.followIdea },
                  { value: "en", label: "English" },
                  { value: "id", label: "Bahasa Indonesia" },
                ]}
                compact
                testId="settings-film-language"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.look}</span>
              <Select
                ariaLabel={c.look}
                value={settings.defaults.styleId}
                onChange={(styleId) => setDefaults({ styleId })}
                options={styles.map((sp) => ({ value: sp.id, label: isId ? sp.titleId : sp.titleEn }))}
                compact
                testId="settings-style"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.fps}</span>
              <Segmented<"30" | "60">
                ariaLabel={c.fps}
                value={String(exportFps) as "30" | "60"}
                onChange={(v) => setExportFps(v === "60" ? 60 : 30)}
                options={[
                  { value: "30", label: "30 fps" },
                  { value: "60", label: "60 fps" },
                ]}
                testIdPrefix="settings-fps"
              />
            </div>
          </div>
          <span className="mh-muted">{c.fpsHelp}</span>
          <div className="ms-settings-grid">
            <div className="mh-field">
              <span className="mh-label">{d.music}</span>
              <Select
                ariaLabel={d.music}
                value={settings.defaults.music}
                onChange={(music) => setDefaults({ music })}
                options={[
                  { value: "auto", label: d.musicAuto },
                  ...UPSTREAM_STEM_PACKS.map((p) => ({ value: p.id, label: isId ? p.titleId : p.titleEn })),
                  { value: "none", label: d.musicNone },
                ]}
                compact
                testId="settings-music"
              />
            </div>
          </div>
          <label className="ms-desk-actions" style={{ gap: 8 }}>
            <Switch checked={settings.defaults.autoSfx} onChange={(autoSfx) => setDefaults({ autoSfx })} ariaLabel={d.sfx} testId="settings-sfx" />
            <span className="ms-desk-text" style={{ margin: 0 }}>
              {d.sfx}
            </span>
          </label>
        </Card>

        <Card id="settings-brand" title={c.brand} help={c.brandHelp} hidden={section !== "brand"}>
          <div className="ms-desk-row" style={{ alignItems: "flex-start", gap: 20 }}>
            <div className="mh-field" style={{ flex: "1 1 320px", minWidth: 0, gap: 14 }}>
              <TextField label={c.brandName} value={brand.name} maxLength={60} onChange={(e) => setBrand({ name: e.target.value })} testId="settings-brand-name" />

              <span className="mh-label">{c.captions}</span>
              <label className="ms-desk-actions" style={{ gap: 8 }}>
                <Switch checked={brand.captionsOn} onChange={(captionsOn) => setBrand({ captionsOn })} ariaLabel={c.captionsOn} testId="settings-captions-on" />
                <span className="ms-desk-text" style={{ margin: 0 }}>
                  {c.captionsOn}
                </span>
              </label>
              <div className="ms-settings-grid">
                <div className="mh-field">
                  <span className="mh-label">{c.preset}</span>
                  <Select<CaptionPresetId>
                    ariaLabel={c.preset}
                    value={brand.captionPresetId}
                    onChange={(id) => setBrand({ captionPresetId: id, caption: { ...CAPTION_PRESETS[id] } })}
                    options={CAPTION_PRESET_IDS.map((id) => ({ value: id, label: b.presets[id] }))}
                    compact
                    testId="settings-caption-preset"
                  />
                </div>
                <div className="mh-field">
                  <span className="mh-label">{c.font}</span>
                  <Select
                    ariaLabel={c.font}
                    value={cap.fontFamily}
                    onChange={(fontFamily) => setCaption({ fontFamily })}
                    options={fontOptions.map((f) => ({ value: f, label: f }))}
                    compact
                    testId="settings-caption-font"
                  />
                </div>
                <div className="mh-field">
                  <span className="mh-label">{c.words}</span>
                  <Segmented<"1" | "2" | "3" | "4">
                    ariaLabel={c.words}
                    value={String(cap.maxWords) as "1" | "2" | "3" | "4"}
                    onChange={(v) => setCaption({ maxWords: Number(v) })}
                    options={(["1", "2", "3", "4"] as const).map((v) => ({ value: v, label: v }))}
                    testIdPrefix="settings-caption-words"
                  />
                </div>
                <div className="mh-field">
                  <span className="mh-label">{c.position}</span>
                  <Segmented<"upper" | "middle" | "lower">
                    ariaLabel={c.position}
                    value={cap.position}
                    onChange={(position) => setCaption({ position })}
                    options={[
                      { value: "upper", label: c.posUpper },
                      { value: "middle", label: c.posMiddle },
                      { value: "lower", label: c.posLower },
                    ]}
                    testIdPrefix="settings-caption-position"
                  />
                </div>
              </div>
              <Slider label={c.size} value={Math.round(cap.sizeScale * 100)} min={60} max={160} step={5} unit="%" onChange={(v) => setCaption({ sizeScale: v / 100 })} testId="settings-caption-size" />
              <label className="ms-desk-actions" style={{ gap: 8 }}>
                <Switch checked={cap.uppercase} onChange={(uppercase) => setCaption({ uppercase })} ariaLabel={c.uppercase} testId="settings-caption-uppercase" />
                <span className="ms-desk-text" style={{ margin: 0 }}>
                  {c.uppercase}
                </span>
              </label>
              {(
                [
                  ["textCss", c.textColour],
                  ["accentCss", c.accentColour],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="mh-field">
                  <span className="mh-label">{label}</span>
                  <div className="ms-desk-actions" style={{ gap: 6 }}>
                    {CAPTION_COLOURS.map((col) => (
                      <ColorSwatch
                        key={col.css}
                        color={col.css}
                        label={`${label}: ${isId ? col.id : col.en}`}
                        selected={cap[key] === col.css}
                        onSelect={() => setCaption({ [key]: col.css })}
                        testId={`settings-${key}-${col.css.slice(1)}`}
                      />
                    ))}
                  </div>
                </div>
              ))}
              <div className="mh-field">
                <div className="ms-desk-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void pickFile(".ttf,.otf,.woff,.woff2").then(async (file) => {
                        if (!file) return;
                        try {
                          const family = await addFont(file);
                          setCaption({ fontFamily: family });
                        } catch (err) {
                          fail(err);
                        }
                      })
                    }
                    data-testid="settings-upload-font"
                  >
                    <Type size={13} aria-hidden="true" />
                    <span>{c.uploadFont}</span>
                  </Button>
                  {fonts.map((f) => (
                    <Button key={f.family} variant="ghost" size="sm" onClick={() => void removeFont(f.family).catch(fail)} aria-label={c.removeFont(f.family)}>
                      <Trash2 size={12} aria-hidden="true" />
                      <span>{f.family}</span>
                    </Button>
                  ))}
                </div>
                <span className="mh-muted">{c.fontHelp}</span>
              </div>

              <span className="mh-label">{c.watermark}</span>
              <Segmented<"off" | "text" | "image">
                ariaLabel={c.watermark}
                value={wm.kind}
                onChange={(kind) => setWm({ kind })}
                options={[
                  { value: "off", label: c.wmOff },
                  { value: "text", label: c.wmText },
                  { value: "image", label: c.wmImage },
                ]}
                testIdPrefix="settings-wm-kind"
              />
              {wm.kind === "text" ? (
                <TextField label={c.wmTextLabel} value={wm.text} maxLength={40} placeholder={c.wmTextPlaceholder} onChange={(e) => setWm({ text: e.target.value })} testId="settings-wm-text" />
              ) : null}
              {wm.kind === "image" ? (
                <div className="mh-field">
                  <div className="ms-desk-actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        void pickFile("image/svg+xml,image/png,image/webp,image/jpeg").then((file) => (file ? setLogo(file).catch(fail) : undefined))
                      }
                      data-testid="settings-upload-logo"
                    >
                      <ImagePlus size={13} aria-hidden="true" />
                      <span>{c.uploadLogo}</span>
                    </Button>
                    {logoDataUrl ? (
                      <>
                        <img src={logoDataUrl} alt="" style={{ height: 28, maxWidth: 120, objectFit: "contain" }} />
                        <Button variant="ghost" size="sm" onClick={() => void setLogo(null).catch(fail)}>
                          <Trash2 size={12} aria-hidden="true" />
                          <span>{c.removeLogo}</span>
                        </Button>
                      </>
                    ) : null}
                  </div>
                  <span className="mh-muted">{c.logoHelp}</span>
                </div>
              ) : null}
              {wm.kind !== "off" ? (
                <>
                  <div className="mh-field">
                    <span className="mh-label" id="settings-wm-pos-label">
                      {c.wmPosition}: {b.positions[wm.position]}
                    </span>
                    <div className="ms-wm-grid" role="radiogroup" aria-labelledby="settings-wm-pos-label">
                      {POSITIONS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          role="radio"
                          aria-checked={wm.position === p}
                          aria-label={b.positions[p]}
                          className="ms-wm-cell"
                          onClick={() => setWm({ position: p })}
                          data-testid={`settings-wm-pos-${p}`}
                        />
                      ))}
                    </div>
                  </div>
                  <Slider label={c.wmSize} value={wm.sizePct} min={2} max={20} step={1} unit="%" onChange={(sizePct) => setWm({ sizePct })} testId="settings-wm-size" />
                  <Slider label={c.wmOpacity} value={wm.opacityPct} min={10} max={100} step={5} unit="%" onChange={(opacityPct) => setWm({ opacityPct })} testId="settings-wm-opacity" />
                  <div className="mh-field">
                    <span className="mh-label">{c.wmDisplay}</span>
                    <Select<"always" | "end" | "start-end">
                      ariaLabel={c.wmDisplay}
                      value={wm.display}
                      onChange={(display) => setWm({ display })}
                      options={[
                        { value: "always", label: c.wmAlways },
                        { value: "end", label: c.wmEnd },
                        { value: "start-end", label: c.wmStartEnd },
                      ]}
                      compact
                      testId="settings-wm-display"
                    />
                  </div>
                  <label className="ms-desk-actions" style={{ gap: 8 }}>
                    <Switch checked={wm.captionAware} onChange={(captionAware) => setWm({ captionAware })} ariaLabel={c.wmCaptionAware} testId="settings-wm-caption-aware" />
                    <span className="ms-desk-text" style={{ margin: 0 }}>
                      {c.wmCaptionAware}
                    </span>
                  </label>
                </>
              ) : null}
            </div>
            <div className="mh-field" style={{ flex: "0 1 280px", minWidth: 0 }}>
              <span className="mh-label">{c.preview}</span>
              <BrandPreview aspect={settings.defaults.aspect} />
            </div>
          </div>
        </Card>

        <Card id="settings-character" title={c.characters} help={c.charactersHelp} hidden={section !== "film"}>
          <div className="ms-settings-grid">
            <div className="mh-field">
              <span className="mh-label">{c.characters}</span>
              <Select
                ariaLabel={c.characters}
                value={settings.mainCharacter.id}
                onChange={(id) => update((s) => ({ ...s, mainCharacter: { id, version: "latest" } }))}
                options={library.map((ch) => ({
                  value: ch.id,
                  label: `${isId ? ch.nameId : ch.nameEn} · ${ch.builtIn ? c.houseCharacter : c.imported}`,
                }))}
                compact
                testId="settings-main-character"
              />
            </div>
            <span className="mh-muted">{c.followLatest}</span>
          </div>
          {library.length === 1 ? <span className="mh-muted">{c.noImported}</span> : null}
        </Card>

        <Card id="settings-voice" title={c.voice} help={c.voiceHelp} hidden={section !== "voice"}>
          <div className="ms-settings-grid">
            <div className="mh-field">
              <span className="mh-label">{c.narratorId}</span>
              <Select<"id-ID-ArdiNeural" | "id-ID-GadisNeural">
                ariaLabel={c.narratorId}
                value={settings.voices.narratorId}
                onChange={(narratorId) => update((s) => ({ ...s, voices: { ...s.voices, narratorId } }))}
                options={EDGE_ID_VOICES.map((v) => ({ value: v.id, label: isId ? v.labelId : v.labelEn }))}
                compact
                testId="settings-narrator-id"
              />
            </div>
            <div className="mh-field">
              <span className="mh-label">{c.narratorEn}</span>
              <Select
                ariaLabel={c.narratorEn}
                value={settings.voices.narratorEn}
                onChange={(narratorEn) => update((s) => ({ ...s, voices: { ...s.voices, narratorEn } }))}
                options={KOKORO_VOICES.map((v) => ({ value: v.id, label: isId ? v.labelId : v.labelEn }))}
                compact
                testId="settings-narrator-en"
              />
            </div>
          </div>
          <div className="mh-field" data-testid="settings-voice-key">
            <span className="mh-label">{c.voiceKey}</span>
            {voiceKey ? (
              <div className="ms-desk-actions">
                <KeyRound size={14} aria-hidden="true" />
                <span className="ms-mono" data-testid="settings-voice-key-status">
                  {c.voiceKeySaved(maskKey(voiceKey.apiKey), voiceKey.shared)}
                </span>
                {voiceKey.shared ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      forgetVoiceKey();
                      setVoiceKey(loadVoiceKey());
                      showToast(c.keyForgotten);
                    }}
                    data-testid="settings-voice-key-forget"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>{c.forgetKey}</span>
                  </Button>
                )}
              </div>
            ) : (
              <form
                className="ms-desk-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!voiceKeyDraft.trim()) return;
                  saveVoiceKey(voiceKeyDraft);
                  setVoiceKeyDraft("");
                  setVoiceKey(loadVoiceKey());
                  retryVoices();
                }}
              >
                <TextField
                  type="password"
                  autoComplete="off"
                  aria-label={c.voiceKey}
                  placeholder="AIza…"
                  value={voiceKeyDraft}
                  onChange={(e) => setVoiceKeyDraft(e.target.value)}
                  compact
                  testId="settings-voice-key-input"
                />
                <Button type="submit" variant="secondary" size="sm" disabled={!voiceKeyDraft.trim()} data-testid="settings-voice-key-save">
                  {c.voiceKeySave}
                </Button>
              </form>
            )}
            <span className="mh-muted">{voiceKey ? c.voiceKeyHelp : `${c.voiceKeyNone} ${c.voiceKeyHelp}`}</span>
          </div>
        </Card>

        <Card id="settings-ai" title={c.ai} help={c.aiHelp} hidden={section !== "voice"}>
          <div className="ms-desk-actions">
            <KeyRound size={14} aria-hidden="true" />
            <span className="ms-desk-text ms-mono" style={{ margin: 0 }} data-testid="settings-ai-status">
              {ai?.apiKey ? c.aiSaved(AI_PROVIDERS.find((p) => p.id === ai.provider)?.label ?? ai.provider, maskKey(ai.apiKey)) : c.aiNone}
            </span>
            {ai?.apiKey ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  forgetAiKey();
                  setAi(loadAiConnection());
                  showToast(c.keyForgotten);
                }}
                data-testid="settings-forget-key"
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>{c.forgetKey}</span>
              </Button>
            ) : null}
          </div>
        </Card>

        <Card id="settings-storage" title={c.storage} help={c.storageHelp} hidden={section !== "storage"}>
          <div className="ms-desk-actions">
            <Button variant="secondary" size="sm" onClick={onOpenInfo} data-testid="settings-open-sync">
              <Globe2 size={13} aria-hidden="true" />
              <span>{c.openSync}</span>
            </Button>
          </div>
        </Card>

        <div className="ms-desk-actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              reset();
              showToast(c.resetDone);
            }}
            data-testid="settings-reset"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>{c.reset}</span>
          </Button>
        </div>
      </div>
    </main>
  );
}
