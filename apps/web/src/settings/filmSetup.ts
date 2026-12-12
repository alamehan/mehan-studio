import { isHumanoidAssetMetadata } from "@mehan-studio/assets-core";
import { CAPTION_PRESETS, type CaptionPresetId } from "@mehan-studio/engine";
import type { LocalAssetBankEntry } from "@mehan-studio/pipeline/browser";
import { create } from "zustand";
import { type FilmAspect, type FilmLanguage, type FilmLength, type MainCharacterChoice, useSettingsStore } from "./studioSettings.js";

/** Step ① Setup: the choices for the next film, prefilled from the Owner's defaults. */
export interface FilmSetup {
  aspect: FilmAspect;
  length: FilmLength;
  language: FilmLanguage;
  styleId: string;
  caption: CaptionPresetId | "off";
  mainCharacter: MainCharacterChoice;
  /** Keep the character version this film was built with. */
  pinCharacter: boolean;
  /** "auto" (the story's mood), a music pack, or "none". */
  music: string;
  autoSfx: boolean;
}

function setupFromSettings(): FilmSetup {
  const s = useSettingsStore.getState().settings;
  return {
    aspect: s.defaults.aspect,
    length: s.defaults.length,
    language: s.defaults.language,
    styleId: s.defaults.styleId,
    caption: s.brand.captionsOn ? s.brand.captionPresetId : "off",
    mainCharacter: s.mainCharacter,
    pinCharacter: s.mainCharacter.version !== "latest",
    music: s.defaults.music,
    autoSfx: s.defaults.autoSfx,
  };
}

interface FilmSetupState {
  setup: FilmSetup;
  patch: (p: Partial<FilmSetup>) => void;
  resetFromDefaults: () => void;
  saveAsDefault: () => void;
}

export const useFilmSetup = create<FilmSetupState>((set, get) => ({
  setup: setupFromSettings(),
  patch: (p) => set({ setup: { ...get().setup, ...p } }),
  resetFromDefaults: () => set({ setup: setupFromSettings() }),
  saveAsDefault: () => {
    const f = get().setup;
    useSettingsStore.getState().update((s) => ({
      ...s,
      defaults: { ...s.defaults, aspect: f.aspect, length: f.length, language: f.language, styleId: f.styleId, music: f.music, autoSfx: f.autoSfx },
      brand: {
        ...s.brand,
        captionsOn: f.caption !== "off",
        ...(f.caption !== "off" && f.caption !== s.brand.captionPresetId
          ? { captionPresetId: f.caption, caption: { ...s.brand.caption, ...presetBase(f.caption) } }
          : {}),
      },
      mainCharacter: f.mainCharacter,
    }));
  },
}));

function presetBase(id: CaptionPresetId) {
  return CAPTION_PRESETS[id];
}

const ID_WORDS = /\b(yang|dan|ini|itu|kenapa|mengapa|bagaimana|dengan|untuk|adalah|seorang|lalu|di|ke|dari|tidak|bisa)\b/i;

/** The film's language: the Setup choice, or the idea's own language when set to follow it. */
export function filmLanguageFor(setup: FilmSetup, idea: string, uiLocale: "en" | "id"): "en" | "id" {
  if (setup.language !== "auto") return setup.language;
  if (!idea.trim()) return uiLocale;
  return ID_WORDS.test(idea) ? "id" : "en";
}

export interface LibraryCharacter {
  id: string;
  nameEn: string;
  nameId: string;
  /** Library version (house character: release number; imported: when it was pinned). */
  version: string;
  /** Asset-bank model for an imported character. */
  assetId?: string;
  builtIn: boolean;
}

const HOUSE_CHARACTER: LibraryCharacter = {
  id: "alamehan",
  nameEn: "Alamehan",
  nameId: "Alamehan",
  version: "1",
  builtIn: true,
};

/** The character library: the house character plus every humanoid model in the asset bank. */
export function characterLibrary(bank: readonly LocalAssetBankEntry[]): LibraryCharacter[] {
  const imported = bank
    .filter((e) => isHumanoidAssetMetadata({ rig: e.catalogEntry.rig, jointIds: e.catalogEntry.joints, tags: e.catalogEntry.tags }))
    .map((e) => ({
      id: e.catalogEntry.id,
      nameEn: e.catalogEntry.titleEn,
      nameId: e.catalogEntry.titleId,
      version: e.pinnedAtIso.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 40),
      assetId: e.catalogEntry.id,
      builtIn: false,
    }));
  return [HOUSE_CHARACTER, ...imported];
}

/** What the film service receives: the character, its version (latest or pinned) and model. */
export function mainCharacterRequest(setup: FilmSetup, library: readonly LibraryCharacter[]) {
  const ch = library.find((c) => c.id === setup.mainCharacter.id) ?? HOUSE_CHARACTER;
  return {
    characterId: ch.id,
    version: setup.pinCharacter ? ch.version : "latest",
    ...(ch.assetId ? { assetId: ch.assetId } : {}),
  };
}
