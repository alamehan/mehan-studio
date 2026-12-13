import {
  type BrandOverlaySpec,
  CAPTION_PRESETS,
  type CaptionPresetId,
  type CaptionPresetSpec,
  type WatermarkPosition,
  type WatermarkSpec,
} from "@mehan-studio/engine";
import { useMemo } from "react";
import { create } from "zustand";
import { kvDelete, kvGet, kvSet } from "../storage/projectStore.js";

/**
 * The Owner's settings: recommended defaults (MASTER-PLAN §6), the Brand Kit (caption preset,
 * fonts, watermark), the main character and opt-ins. Small values live in localStorage so the
 * first paint already has them; uploaded fonts and the logo live in IndexedDB.
 */

export type FilmLength = "test8s" | "short15s" | "standard" | "full60s";
export type FilmAspect = "9:16" | "16:9" | "1:1";
export type FilmLanguage = "auto" | "en" | "id";
export type WatermarkKind = "off" | "text" | "image";

export interface WatermarkSettings {
  kind: WatermarkKind;
  text: string;
  position: WatermarkPosition;
  sizePct: number;
  opacityPct: number;
  display: WatermarkSpec["display"];
  captionAware: boolean;
}

export interface BrandKitSettings {
  name: string;
  captionsOn: boolean;
  captionPresetId: CaptionPresetId;
  /** The preset as edited (font, size, colours, words, position). */
  caption: CaptionPresetSpec;
  watermark: WatermarkSettings;
}

export interface MainCharacterChoice {
  /** `alamehan` or an asset-bank character id. */
  id: string;
  /** `latest` follows the library; otherwise a pinned version. */
  version: string;
}

export interface FilmDefaults {
  aspect: FilmAspect;
  length: FilmLength;
  language: FilmLanguage;
  styleId: string;
  quality: "draft" | "final";
  fps: 30 | 60;
  shotTempo: "auto" | "calm" | "fast";
  /** "auto" follows the story's mood; a pack id, or "none" for no music. */
  music: string;
  /** Sound effects placed automatically on cuts and actions. */
  autoSfx: boolean;
}

export interface StudioSettings {
  version: 1;
  firstRunDone: boolean;
  locale: "en" | "id";
  theme: "light" | "dark";
  defaults: FilmDefaults;
  brand: BrandKitSettings;
  mainCharacter: MainCharacterChoice;
  /** Narrator voices by film language (characters pick theirs in the Studio). */
  voices: { narratorId: "id-ID-ArdiNeural" | "id-ID-GadisNeural"; narratorEn: string };
  /** Credit models and assets at the end of a film. */
  attribution: boolean;
}

export const RECOMMENDED_SETTINGS: StudioSettings = {
  version: 1,
  firstRunDone: false,
  locale: "en",
  theme: "light",
  defaults: {
    aspect: "9:16",
    length: "full60s",
    language: "auto",
    styleId: "cinema-3d",
    quality: "final",
    fps: 30,
    shotTempo: "auto",
    music: "auto",
    autoSfx: true,
  },
  brand: {
    name: "",
    captionsOn: true,
    captionPresetId: "pop-pill",
    caption: { ...CAPTION_PRESETS["pop-pill"] },
    watermark: {
      kind: "text",
      text: "",
      position: "br",
      sizePct: 4,
      opacityPct: 70,
      display: "always",
      captionAware: true,
    },
  },
  mainCharacter: { id: "alamehan", version: "latest" },
  voices: { narratorId: "id-ID-ArdiNeural", narratorEn: "af_heart" },
  attribution: false,
};

const SETTINGS_KEY = "mehan-studio-settings-v1";
const FONTS_KEY = "brand.fonts.v1";
const LOGO_KEY = "brand.logo.v1";
const FILM_META_KEY = "film-meta.v1";

/** Fills anything missing or malformed from the recommended settings. */
export function normalizeSettings(raw: unknown): StudioSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<StudioSettings>;
  const d = RECOMMENDED_SETTINGS;
  const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  const num = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  const rd = (r.defaults ?? {}) as Partial<FilmDefaults>;
  const rb = (r.brand ?? {}) as Partial<BrandKitSettings>;
  const rw = (rb.watermark ?? {}) as Partial<WatermarkSettings>;
  const presetId = pick(rb.captionPresetId, Object.keys(CAPTION_PRESETS) as CaptionPresetId[], d.brand.captionPresetId);
  const base = CAPTION_PRESETS[presetId];
  const rc = (rb.caption ?? {}) as Partial<CaptionPresetSpec>;
  const css = (v: unknown, fallback: string) => (typeof v === "string" && v.length <= 60 && !/[;{}<>]/.test(v) ? v : fallback);
  const caption: CaptionPresetSpec = {
    ...base,
    fontFamily: typeof rc.fontFamily === "string" && rc.fontFamily.length <= 80 && !/["\\;{}<>]/.test(rc.fontFamily) ? rc.fontFamily : base.fontFamily,
    fontWeight: num(rc.fontWeight, 300, 900, base.fontWeight),
    sizeScale: num(rc.sizeScale, 0.5, 1.8, base.sizeScale),
    textCss: css(rc.textCss, base.textCss),
    accentCss: css(rc.accentCss, base.accentCss),
    fillCss: css(rc.fillCss, base.fillCss),
    strokeCss: css(rc.strokeCss, base.strokeCss),
    maxWords: Math.round(num(rc.maxWords, 1, 4, base.maxWords)),
    position: pick(rc.position, ["upper", "middle", "lower"] as const, base.position),
    uppercase: typeof rc.uppercase === "boolean" ? rc.uppercase : base.uppercase,
  };
  const mc = (r.mainCharacter ?? {}) as Partial<MainCharacterChoice>;
  return {
    version: 1,
    firstRunDone: r.firstRunDone === true,
    locale: pick(r.locale, ["en", "id"] as const, d.locale),
    theme: pick(r.theme, ["light", "dark"] as const, d.theme),
    defaults: {
      aspect: pick(rd.aspect, ["9:16", "16:9", "1:1"] as const, d.defaults.aspect),
      length: pick(rd.length, ["test8s", "short15s", "standard", "full60s"] as const, d.defaults.length),
      language: pick(rd.language, ["auto", "en", "id"] as const, d.defaults.language),
      styleId: typeof rd.styleId === "string" && /^[a-z0-9-]{1,40}$/.test(rd.styleId) ? rd.styleId : d.defaults.styleId,
      quality: pick(rd.quality, ["draft", "final"] as const, d.defaults.quality),
      fps: pick(rd.fps, [30, 60] as const, d.defaults.fps),
      shotTempo: pick(rd.shotTempo, ["auto", "calm", "fast"] as const, d.defaults.shotTempo),
      music: typeof rd.music === "string" && /^(auto|none|[a-z0-9-]{2,60})$/.test(rd.music) ? rd.music : d.defaults.music,
      autoSfx: typeof rd.autoSfx === "boolean" ? rd.autoSfx : d.defaults.autoSfx,
    },
    brand: {
      name: typeof rb.name === "string" ? rb.name.slice(0, 60) : "",
      captionsOn: typeof rb.captionsOn === "boolean" ? rb.captionsOn : true,
      captionPresetId: presetId,
      caption,
      watermark: {
        kind: pick(rw.kind, ["off", "text", "image"] as const, d.brand.watermark.kind),
        text: typeof rw.text === "string" ? rw.text.slice(0, 40) : "",
        position: pick(rw.position, ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"] as const, d.brand.watermark.position),
        sizePct: num(rw.sizePct, 2, 30, d.brand.watermark.sizePct),
        opacityPct: num(rw.opacityPct, 0, 100, d.brand.watermark.opacityPct),
        display: pick(rw.display, ["always", "end", "start-end"] as const, d.brand.watermark.display),
        captionAware: typeof rw.captionAware === "boolean" ? rw.captionAware : true,
      },
    },
    voices: {
      narratorId: (r.voices as { narratorId?: unknown } | undefined)?.narratorId === "id-ID-GadisNeural" ? "id-ID-GadisNeural" : "id-ID-ArdiNeural",
      narratorEn: pick((r.voices as { narratorEn?: unknown } | undefined)?.narratorEn, ["af_heart", "bf_emma", "am_adam", "am_michael", "am_fenrir", "bm_george"], d.voices.narratorEn),
    },
    mainCharacter: {
      id: typeof mc.id === "string" && /^[a-z0-9-]{1,80}$/.test(mc.id) ? mc.id : "alamehan",
      version: typeof mc.version === "string" && /^[A-Za-z0-9._:-]{1,40}$/.test(mc.version) ? mc.version : "latest",
    },
    attribution: r.attribution === true,
  };
}

function readSaved(): StudioSettings {
  try {
    if (typeof localStorage === "undefined") return RECOMMENDED_SETTINGS;
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : RECOMMENDED_SETTINGS;
  } catch {
    return RECOMMENDED_SETTINGS;
  }
}

function writeSaved(s: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Private mode or full storage: the settings still apply for this visit.
  }
}

export interface BrandFont {
  family: string;
  fileName: string;
  bytes: ArrayBuffer;
}

export interface FilmMeta {
  tags: string[];
  /** Approved plan: the scene hash at approval. */
  lock?: { sceneSha256: string; atIso: string };
  /** The main character version the film was built with (per-film pin). */
  character?: MainCharacterChoice;
  /** Objects without a real model yet (from the film compiler's report). */
  standIns?: string[];
  /** Caption style chosen in Setup for this film (the Brand Kit preset otherwise). */
  caption?: CaptionPresetId | "off";
  /** Build rounds applied before shooting (the next prompt is round buildRound + 1). */
  buildRound?: number;
  updatedIso?: string;
}

interface SettingsState {
  settings: StudioSettings;
  fonts: BrandFont[];
  logoDataUrl: string | null;
  logoImage: HTMLImageElement | null;
  filmMeta: Record<string, FilmMeta>;
  hydrated: boolean;
  update: (patch: (s: StudioSettings) => StudioSettings) => void;
  reset: () => void;
  hydrate: () => Promise<void>;
  addFont: (file: File) => Promise<string>;
  removeFont: (family: string) => Promise<void>;
  setLogo: (file: File | null) => Promise<void>;
  setFilmMeta: (slug: string, patch: Partial<FilmMeta>) => void;
}

const FONT_EXT = /\.(ttf|otf|woff2?)$/i;
const MAX_FONT_BYTES = 4 * 1024 * 1024;
const MAX_LOGO_BYTES = 512 * 1024;

async function registerFont(font: BrandFont): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined") return;
  const face = new FontFace(font.family, font.bytes);
  await face.load();
  document.fonts.add(face);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The logo could not be read."));
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("read failed"));
    r.readAsDataURL(file);
  });
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: readSaved(),
  fonts: [],
  logoDataUrl: null,
  logoImage: null,
  filmMeta: {},
  hydrated: false,

  update: (patch) => {
    const next = normalizeSettings(patch(get().settings));
    writeSaved(next);
    set({ settings: next });
  },

  reset: () => {
    const keep = get().settings;
    const next = { ...RECOMMENDED_SETTINGS, firstRunDone: true, locale: keep.locale, theme: keep.theme };
    writeSaved(next);
    set({ settings: next });
  },

  hydrate: async () => {
    if (get().hydrated) return;
    const [fonts, logo, meta] = await Promise.all([
      kvGet<BrandFont[]>(FONTS_KEY).catch(() => undefined),
      kvGet<string>(LOGO_KEY).catch(() => undefined),
      kvGet<Record<string, FilmMeta>>(FILM_META_KEY).catch(() => undefined),
    ]);
    for (const f of fonts ?? []) await registerFont(f).catch(() => undefined);
    const logoImage = logo ? await loadImage(logo).catch(() => null) : null;
    set({ fonts: fonts ?? [], logoDataUrl: logo ?? null, logoImage, filmMeta: meta ?? {}, hydrated: true });
  },

  addFont: async (file) => {
    if (!FONT_EXT.test(file.name)) throw new Error("Use a TTF, OTF, WOFF or WOFF2 font file.");
    if (file.size > MAX_FONT_BYTES) throw new Error("The font file is larger than 4 MB.");
    const bytes = await file.arrayBuffer();
    const family = `Brand ${file.name.replace(FONT_EXT, "").replace(/[^A-Za-z0-9 -]/g, " ").trim().slice(0, 40) || "Font"}`;
    const font: BrandFont = { family, fileName: file.name.slice(0, 120), bytes };
    await registerFont(font);
    const fonts = [...get().fonts.filter((f) => f.family !== family), font];
    await kvSet(FONTS_KEY, fonts);
    set({ fonts });
    return family;
  },

  removeFont: async (family) => {
    const fonts = get().fonts.filter((f) => f.family !== family);
    await kvSet(FONTS_KEY, fonts);
    set({ fonts });
    const s = get().settings;
    if (s.brand.caption.fontFamily === family) {
      get().update((x) => ({ ...x, brand: { ...x.brand, caption: { ...x.brand.caption, fontFamily: CAPTION_PRESETS[x.brand.captionPresetId].fontFamily } } }));
    }
  },

  setLogo: async (file) => {
    if (!file) {
      await kvDelete(LOGO_KEY);
      set({ logoDataUrl: null, logoImage: null });
      return;
    }
    if (!/^image\/(svg\+xml|png|webp|jpeg)$/.test(file.type)) throw new Error("Use an SVG, PNG, WebP or JPEG logo.");
    if (file.size > MAX_LOGO_BYTES) throw new Error("The logo is larger than 512 KB.");
    const url = await fileToDataUrl(file);
    const img = await loadImage(url);
    await kvSet(LOGO_KEY, url);
    set({ logoDataUrl: url, logoImage: img });
  },

  setFilmMeta: (slug, patch) => {
    const prev = get().filmMeta[slug] ?? { tags: [] };
    const filmMeta = { ...get().filmMeta, [slug]: { ...prev, ...patch, updatedIso: new Date().toISOString() } };
    set({ filmMeta });
    void kvSet(FILM_META_KEY, filmMeta).catch(() => undefined);
  },
}));

/** The overlay every stage draws (preview, stills and export): captions preset and watermark. */
export function brandOverlayFrom(
  settings: StudioSettings,
  logoImage: HTMLImageElement | null,
  logoKey: string | null,
  filmCaption?: CaptionPresetId | "off",
): BrandOverlaySpec | undefined {
  const b = settings.brand;
  // A film's own caption choice: off, the Brand Kit preset as edited, or another preset.
  const captionsOn = filmCaption === undefined ? b.captionsOn : filmCaption !== "off";
  const caption =
    filmCaption === undefined || filmCaption === "off" || filmCaption === b.captionPresetId
      ? b.caption
      : { ...CAPTION_PRESETS[filmCaption] };
  const w = b.watermark;
  const watermark: WatermarkSpec | undefined =
    w.kind === "text" && (w.text.trim() || b.name.trim())
      ? {
          kind: "text",
          text: (w.text.trim() || b.name.trim()).slice(0, 40),
          fontFamily: b.caption.fontFamily,
          position: w.position,
          sizePct: w.sizePct,
          opacityPct: w.opacityPct,
          display: w.display,
          captionAware: w.captionAware,
        }
      : w.kind === "image" && logoImage
        ? {
            kind: "image",
            image: logoImage,
            imageKey: logoKey ?? "logo",
            position: w.position,
            sizePct: w.sizePct,
            opacityPct: w.opacityPct,
            display: w.display,
            captionAware: w.captionAware,
          }
        : undefined;
  return {
    ...(captionsOn ? { caption } : { hideCaptions: true }),
    ...(watermark ? { watermark } : {}),
  };
}

/** Current Brand Kit overlay, for code outside React (the MP4 exporter). */
export function getActiveBrandOverlay(slug?: string): BrandOverlaySpec | undefined {
  const st = useSettingsStore.getState();
  const filmCaption = slug ? st.filmMeta[slug]?.caption : undefined;
  return brandOverlayFrom(st.settings, st.logoImage, st.logoDataUrl ? String(st.logoDataUrl.length) : null, filmCaption);
}

/** Waits until the Brand Kit font is ready, so captions are measured with the real glyphs. */
export async function brandFontsReady(overlay: BrandOverlaySpec | undefined): Promise<void> {
  if (!overlay?.caption || typeof document === "undefined" || !document.fonts) return;
  try {
    await document.fonts.load(`${overlay.caption.fontWeight} 48px "${overlay.caption.fontFamily}"`);
  } catch {
    // An unknown family falls back to the house font.
  }
}

/** React view of the Brand Kit overlay; a new object only when the kit changes. */
export function useBrandOverlay(slug?: string): BrandOverlaySpec | undefined {
  const settings = useSettingsStore((s) => s.settings);
  const logoImage = useSettingsStore((s) => s.logoImage);
  const logoDataUrl = useSettingsStore((s) => s.logoDataUrl);
  const filmCaption = useSettingsStore((s) => (slug ? s.filmMeta[slug]?.caption : undefined));
  return useMemo(
    () => brandOverlayFrom(settings, logoImage, logoDataUrl ? String(logoDataUrl.length) : null, filmCaption),
    [settings, logoImage, logoDataUrl, filmCaption],
  );
}
