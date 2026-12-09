import {
  type CatalogPropEntry,
  clearCustomCatalogProps,
  registerCustomCatalogProps,
} from "@mehan-studio/assets-core";
import { registerExternalGlbBytes } from "@mehan-studio/engine";
import type {
  LocalAssetBankEntry,
  Sand3dPackVaultStats,
} from "@mehan-studio/pipeline/browser";
import type {
  AssetAssemblyPolicy,
  ChannelBrand,
  EpisodeWordMap,
  SceneDocumentV1,
  ScenePatchOperation,
  StylePackManifest,
} from "@mehan-studio/schema";
import type { StyleQualityTier } from "@mehan-studio/styles";
import { create } from "zustand";
import { invalidateEpisodeVoiceCache } from "../audio/BeatVoiceStore.js";
import { stageAudioPlayer, warmEpisodeMasterAudio } from "../audio/StageAudioPlayer.js";
import { STUDIO_COPY, type StudioLocale } from "../i18n/copy.js";
import {
  isStaticWebStudioMode,
  StudioRpcHttpError,
  studioGetJson,
  studioPostJson,
} from "../security/studioRpcClient.js";

export const CLIENT_STUDIO_BUILD_STAMP = "iteration-v3.0";
export type PromptDurationTarget = "short15s" | "standard" | "full60s";
export type CastModeChoice = "stickman" | "mannequin" | "object_only";

export type StudioTabId = "studio" | "assets";
export type StudioTheme = "light" | "dark";
export type MehanAtmosphere = "porcelain" | "confectionery" | "stone" | "matcha" | "obsidian";
export type MehanAccent = "blueberry" | "tangerine" | "strawberry" | "mint" | "grape" | "teal";

export interface StylePackCardInfo extends StylePackManifest {
  previewUrl: string;
}

export interface UndoMetaState {
  cursor: number;
  count: number;
}

export interface LintSummaryState {
  ok: boolean;
  errorCount: number;
  warnCount: number;
}

export interface AgyBridgeStatus {
  mode?: "antigravity" | "standalone_queue";
  connected: boolean;
  lsAddress?: string;
}

interface StudioApiStatePayload {
  serverBuildStamp?: string;
  episodes: string[];
  activeSlug: string;
  scene: SceneDocumentV1 | null;
  baseSha256: string;
  wordMap: EpisodeWordMap | null;
  historyMeta: UndoMetaState;
  lintSummary: LintSummaryState;
  channelBrand: ChannelBrand;
  localAssetBank?: LocalAssetBankEntry[];
  sand3dPackStats?: Sand3dPackVaultStats;
  scenePackCatalogProps?: CatalogPropEntry[];
  stylePacks: StylePackCardInfo[];
  agyStatus: AgyBridgeStatus;
}

interface PatchOrUndoResponse {
  scene: SceneDocumentV1;
  baseSha256: string;
  historyMeta: UndoMetaState;
  wordMap: EpisodeWordMap;
  lintSummary?: LintSummaryState;
}

export interface StudioStoreState {
  loading: boolean;
  locale: StudioLocale;
  theme: StudioTheme;
  atmosphere: MehanAtmosphere;
  accent: MehanAccent;
  activeTab: StudioTabId;

  episodes: string[];
  activeSlug: string;
  scene: SceneDocumentV1 | null;
  baseSha256: string;
  wordMap: EpisodeWordMap | null;
  historyMeta: UndoMetaState;
  lintSummary: LintSummaryState;
  channelBrand: ChannelBrand | null;
  localAssetBank: LocalAssetBankEntry[];
  sand3dPackStats: Sand3dPackVaultStats | null;
  stylePacks: StylePackCardInfo[];
  agyStatus: AgyBridgeStatus;

  playheadSec: number;
  isPlaying: boolean;
  audioMuted: boolean;
  browserSpeechVoice: boolean;
  isExportingMp4: boolean;
  exportProgressPct: number;

  quality: StyleQualityTier;
  userChoseDraftExport: boolean;
  safeZoneVisible: boolean;
  annotationMode: boolean;
  selectedEntityId: string | null;

  autopilot: boolean;
  crewPrompt: string;
  crewDurationTarget: PromptDurationTarget;
  crewAssetPolicy: AssetAssemblyPolicy;
  crewCastMode: CastModeChoice;
  crewActiveStep: number;
  byoaiOpen: boolean;
  newFilmOpen: boolean;
  sand3dTargetPropId: string | null;
  sand3dHydrationTick: number;
  serverBuildMismatch: boolean;
  toastMessage: string | null;

  setLocale: (locale: StudioLocale) => void;
  setTheme: (theme: StudioTheme) => void;
  setAtmosphere: (atmosphere: MehanAtmosphere) => void;
  setAccent: (accent: MehanAccent) => void;
  setActiveTab: (tab: StudioTabId) => void;
  setPlayheadSec: (sec: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setAudioMuted: (muted: boolean) => void;
  setBrowserSpeechVoice: (enabled: boolean) => void;
  setQuality: (quality: StyleQualityTier) => void;
  setSafeZoneVisible: (visible: boolean) => void;
  setAnnotationMode: (active: boolean) => void;
  setAutopilot: (on: boolean) => void;
  setCrewPrompt: (text: string) => void;
  setCrewDurationTarget: (target: PromptDurationTarget) => void;
  setCrewAssetPolicy: (policy: AssetAssemblyPolicy) => void;
  setCrewCastMode: (mode: CastModeChoice) => void;
  setByoaiOpen: (open: boolean) => void;
  setNewFilmOpen: (open: boolean) => void;
  openSand3dLibrary: (targetPropId?: string | null) => void;
  closeSand3dLibrary: () => void;
  bumpSand3dHydrationTick: () => void;
  showToast: (msg: string | null) => void;

  loadState: (slug?: string) => Promise<void>;
  createNewEpisode: (input: {
    slug?: string;
    prompt: string;
    styleId?: string;
    canvasFormat?: "9:16" | "16:9" | "1:1";
    durationTarget?: PromptDurationTarget;
    assetPolicy?: AssetAssemblyPolicy;
    castMode?: CastModeChoice;
    episodeLang?: "en" | "id";
    lightMood?: SceneDocumentV1["environment"]["lightMood"];
    captionStyle?: SceneDocumentV1["captionStyle"];
  }) => Promise<void>;
  pinSand3dToLocalBank: (input: {
    query?: string;
    title?: string;
    dataset?: string;
    entryId?: string;
    usdaPath?: string;
    usdaText?: string;
    customId?: string;
    customTitleEn?: string;
    customTitleId?: string;
  }) => Promise<LocalAssetBankEntry | null>;
  promotePartToJointInLocalBank: (input: {
    sourceAssetId: string;
    partName: string;
    jointType?: "revolute" | "prismatic";
    axis?: [number, number, number];
  }) => Promise<{ entry: LocalAssetBankEntry; jointId: string } | null>;
  importExternalAssetsToLocalBank: (input: {
    kind: "foundry_json" | "glb" | "usda";
    jsonText?: string;
    glbBase64?: string;
    usdaText?: string;
    fileName?: string;
    title?: string;
    titleEn?: string;
    titleId?: string;
    customId?: string;
    category?: string;
    persistToRoot?: boolean;
  }) => Promise<LocalAssetBankEntry[]>;
  removeLocalBankAsset: (assetId: string) => Promise<void>;
  exportMp4InBrowser: () => Promise<void>;
  selectEntity: (entityId: string | null) => Promise<void>;
  patchScene: (
    operations: ScenePatchOperation[],
    options?: { unlock?: boolean },
  ) => Promise<boolean>;
  replaceScene: (nextScene: SceneDocumentV1) => Promise<boolean>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  saveAnnotationNote: (input: {
    kind: "box" | "freehand";
    boundsNormalized: { x: number; y: number; width: number; height: number };
    points: [number, number][];
    note: string;
  }) => Promise<void>;
  saveChannelBrand: (brand: ChannelBrand) => Promise<void>;
  triggerCrewBuild: () => Promise<void>;
  uploadRecordedBeatVoice: (beatId: string, wavBase64: string) => Promise<boolean>;
  synthesizeNeuralVoice: (beatId?: string, voiceId?: string) => Promise<boolean>;
}

export const useStudioStore = create<StudioStoreState>((set, get) => ({
  loading: true,
  locale: "en",
  theme: "light",
  atmosphere: "porcelain",
  accent: "blueberry",
  activeTab: "studio",

  episodes: [],
  activeSlug: "",
  scene: null,
  baseSha256: "",
  wordMap: null,
  historyMeta: { cursor: 0, count: 0 },
  lintSummary: { ok: true, errorCount: 0, warnCount: 0 },
  channelBrand: null,
  localAssetBank: [],
  sand3dPackStats: null,
  stylePacks: [],
  agyStatus: { mode: "standalone_queue", connected: false },

  playheadSec: 0,
  isPlaying: false,
  audioMuted: false,
  browserSpeechVoice: false,
  isExportingMp4: false,
  exportProgressPct: 0,

  quality: "draft",
  userChoseDraftExport: false,
  safeZoneVisible: false,
  annotationMode: false,
  selectedEntityId: null,

  autopilot: true,
  crewPrompt: "",
  crewDurationTarget: "standard",
  crewAssetPolicy: "smart_hybrid",
  crewCastMode: "stickman",
  crewActiveStep: 0,
  byoaiOpen: false,
  newFilmOpen: false,
  sand3dTargetPropId: null,
  sand3dHydrationTick: 0,
  serverBuildMismatch: false,
  toastMessage: null,

  setLocale: (locale) => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
    set({ locale });
  },

  setTheme: (theme) => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme;
    }
    set({ theme });
  },

  setAtmosphere: (atmosphere) => {
    if (typeof document !== "undefined") {
      if (atmosphere === "porcelain") {
        delete document.documentElement.dataset.atmosphere;
      } else {
        document.documentElement.dataset.atmosphere = atmosphere;
      }
    }
    set({ atmosphere });
  },

  setAccent: (accent) => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.accent = accent;
    }
    set({ accent });
  },

  setActiveTab: (activeTab) => {
    stageAudioPlayer.stop();
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
    set({ activeTab, isPlaying: false });
  },

  setPlayheadSec: (playheadSec) => set({ playheadSec: Math.max(0, playheadSec) }),

  setIsPlaying: (isPlaying) => {
    const { activeSlug, baseSha256, scene, wordMap, playheadSec, audioMuted, browserSpeechVoice } =
      get();
    if (isPlaying && scene && wordMap) {
      const startAt =
        playheadSec >= wordMap.totalDurationSec - 0.12 ? 0 : Math.max(0, playheadSec);
      if (startAt !== playheadSec) {
        set({ playheadSec: startAt });
      }
      stageAudioPlayer.start({
        slug: activeSlug,
        baseSha256,
        scene,
        wordMap,
        offsetSec: startAt,
        muted: audioMuted,
        useBrowserSpeechVoice: browserSpeechVoice,
      });
    } else {
      stageAudioPlayer.stop();
    }
    set({ isPlaying });
  },

  setAudioMuted: (audioMuted) => {
    if (audioMuted) {
      stageAudioPlayer.stop();
    } else {
      const { activeSlug, baseSha256, isPlaying, scene, wordMap, playheadSec, browserSpeechVoice } =
        get();
      if (isPlaying && scene && wordMap) {
        stageAudioPlayer.start({
          slug: activeSlug,
          baseSha256,
          scene,
          wordMap,
          offsetSec: playheadSec,
          muted: false,
          useBrowserSpeechVoice: browserSpeechVoice,
        });
      }
    }
    set({ audioMuted });
  },

  setBrowserSpeechVoice: (browserSpeechVoice) => set({ browserSpeechVoice }),
  setQuality: (quality) =>
    set({
      quality,
      userChoseDraftExport: quality === "draft",
    }),
  setSafeZoneVisible: (safeZoneVisible) => set({ safeZoneVisible }),
  setAnnotationMode: (annotationMode) => set({ annotationMode }),
  setAutopilot: (autopilot) => set({ autopilot }),
  setCrewPrompt: (crewPrompt) => set({ crewPrompt }),
  setCrewDurationTarget: (crewDurationTarget) => set({ crewDurationTarget }),
  setCrewAssetPolicy: (crewAssetPolicy) => set({ crewAssetPolicy }),
  setCrewCastMode: (crewCastMode) => set({ crewCastMode }),
  setByoaiOpen: (byoaiOpen) => set({ byoaiOpen }),
  setNewFilmOpen: (newFilmOpen) => set({ newFilmOpen }),
  openSand3dLibrary: (targetPropId = null) => {
    stageAudioPlayer.stop();
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
    set({
      activeTab: "assets",
      isPlaying: false,
      sand3dTargetPropId: targetPropId ?? null,
    });
  },
  closeSand3dLibrary: () => set({ sand3dTargetPropId: null }),
  bumpSand3dHydrationTick: () => set((s) => ({ sand3dHydrationTick: s.sand3dHydrationTick + 1 })),
  showToast: (toastMessage) => set({ toastMessage }),

  loadState: async (slug?: string) => {
    stageAudioPlayer.stop();
    set({ loading: true, isPlaying: false });
    try {
      const qs = slug ? `?slug=${encodeURIComponent(slug)}` : "";
      const payload = await studioGetJson<StudioApiStatePayload>(`/__studio/api/state${qs}`);
      const totalDur = payload.wordMap?.totalDurationSec ?? 0;
      const restingPlayhead =
        payload.scene?.introTransition === "clay_drop" && totalDur > 1.1 ? 0.95 : 0;
      const serverBuildMismatch =
        !isStaticWebStudioMode && payload.serverBuildStamp !== CLIENT_STUDIO_BUILD_STAMP;

      const bankEntries = payload.localAssetBank ?? [];
      const scenePackProps = payload.scenePackCatalogProps ?? [];
      if (bankEntries.length > 0 || scenePackProps.length > 0) {
        registerCustomCatalogProps([
          ...bankEntries.map((e) => e.catalogEntry),
          ...scenePackProps,
        ]);
      }

      set({
        loading: false,
        episodes: payload.episodes,
        activeSlug: payload.activeSlug,
        scene: payload.scene,
        baseSha256: payload.baseSha256,
        wordMap: payload.wordMap,
        historyMeta: payload.historyMeta,
        lintSummary: payload.lintSummary,
        channelBrand: payload.channelBrand,
        localAssetBank: bankEntries,
        sand3dPackStats: payload.sand3dPackStats ?? null,
        crewAssetPolicy:
          payload.scene?.assetPolicy ??
          payload.channelBrand?.defaultAssetPolicy ??
          "smart_hybrid",
        crewCastMode: payload.scene
          ? payload.scene.cast.length === 0
            ? "object_only"
            : payload.scene.cast[0]?.rigStyle === "mannequin"
              ? "mannequin"
              : "stickman"
          : "stickman",
        stylePacks: payload.stylePacks,
        agyStatus: payload.agyStatus,
        serverBuildMismatch,
        playheadSec: restingPlayhead,
        isPlaying: false,
      });
      warmEpisodeMasterAudio(payload.activeSlug, payload.scene, payload.wordMap, payload.baseSha256);
    } catch (err) {
      set({
        loading: false,
        toastMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  createNewEpisode: async ({
    slug,
    prompt,
    styleId,
    canvasFormat,
    durationTarget,
    assetPolicy,
    castMode,
    episodeLang,
    lightMood,
    captionStyle,
  }) => {
    stageAudioPlayer.stop();
    try {
      const effectivePolicy = assetPolicy ?? get().crewAssetPolicy ?? "smart_hybrid";
      const res = await studioPostJson<{
        ok: boolean;
        slug: string;
        scene: SceneDocumentV1;
        baseSha256: string;
        historyMeta: UndoMetaState;
        wordMap: EpisodeWordMap;
        lintSummary?: LintSummaryState;
      }>("/__studio/api/episode/create", {
        slug,
        prompt,
        styleId,
        canvasFormat,
        assetPolicy: effectivePolicy,
        ...(durationTarget ? { durationTarget } : {}),
        ...(castMode ? { castMode } : {}),
        ...(episodeLang ? { episodeLang } : {}),
        ...(lightMood ? { lightMood } : {}),
        ...(captionStyle ? { captionStyle } : {}),
      });

      const nextEpisodes = Array.from(new Set([...get().episodes, res.slug]));
      const restingPlayhead =
        res.scene.introTransition === "clay_drop" && res.wordMap.totalDurationSec > 1.1
          ? 0.95
          : 0;
      set({
        episodes: nextEpisodes,
        activeSlug: res.slug,
        scene: res.scene,
        baseSha256: res.baseSha256,
        historyMeta: res.historyMeta,
        wordMap: res.wordMap,
        ...(res.lintSummary ? { lintSummary: res.lintSummary } : {}),
        crewAssetPolicy: res.scene.assetPolicy ?? effectivePolicy,
        crewCastMode:
          res.scene.cast.length === 0
            ? "object_only"
            : res.scene.cast[0]?.rigStyle === "mannequin"
              ? "mannequin"
              : "stickman",
        playheadSec: restingPlayhead,
        isPlaying: false,
        newFilmOpen: false,
        activeTab: "studio",
        toastMessage:
          get().locale === "id"
            ? `Episode baru '${res.slug}' siap di panggung 3D.`
            : `New episode '${res.slug}' staged at 60fps.`,
      });
      warmEpisodeMasterAudio(res.slug, res.scene, res.wordMap, res.baseSha256);
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
    }
  },

  pinSand3dToLocalBank: async (input) => {
    try {
      const res = await studioPostJson<{
        ok: boolean;
        entry: LocalAssetBankEntry;
        entries: LocalAssetBankEntry[];
        glbBase64: string;
      }>("/__studio/api/asset-bank/pin", input);
      if (!res.ok || !res.entry) return null;

      if (res.glbBase64) {
        const bin = atob(res.glbBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          bytes[i] = bin.charCodeAt(i);
        }
        registerExternalGlbBytes(res.entry.catalogEntry.id, bytes);
      }
      registerCustomCatalogProps((res.entries ?? [res.entry]).map((e) => e.catalogEntry));
      set((s) => ({
        localAssetBank: res.entries ?? [res.entry, ...s.localAssetBank],
        sand3dHydrationTick: s.sand3dHydrationTick + 1,
        toastMessage:
          s.locale === "id"
            ? `Disimpan permanen ke Bank Aset Lokal: ${res.entry.catalogEntry.titleEn}`
            : `Saved permanently to Local Asset Bank: ${res.entry.catalogEntry.titleEn}`,
      }));
      return res.entry;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return null;
    }
  },

  promotePartToJointInLocalBank: async (input) => {
    try {
      const res = await studioPostJson<{
        ok: boolean;
        jointId: string;
        entry: LocalAssetBankEntry;
        entries: LocalAssetBankEntry[];
        glbBase64: string;
      }>("/__studio/api/asset-bank/promote-part-joint", input);
      if (!res.ok || !res.entry) return null;

      if (res.glbBase64) {
        const bin = atob(res.glbBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          bytes[i] = bin.charCodeAt(i);
        }
        registerExternalGlbBytes(res.entry.catalogEntry.id, bytes);
      }
      registerCustomCatalogProps((res.entries ?? [res.entry]).map((e) => e.catalogEntry));
      set((s) => ({
        localAssetBank: res.entries ?? [res.entry, ...s.localAssetBank],
        sand3dHydrationTick: s.sand3dHydrationTick + 1,
        toastMessage:
          s.locale === "id"
            ? `Bagian '${input.partName}' kini punya sendi '${res.jointId}' di Bank Lokal.`
            : `Promoted part '${input.partName}' to joint '${res.jointId}' in Local Bank.`,
      }));
      return { entry: res.entry, jointId: res.jointId };
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return null;
    }
  },

  importExternalAssetsToLocalBank: async (input) => {
    try {
      const res = await studioPostJson<{
        ok: boolean;
        imported?: Array<{ entry: LocalAssetBankEntry; glbBase64: string }>;
        entries?: LocalAssetBankEntry[];
        error?: string;
      }>("/__studio/api/asset-bank/import", input);
      if (!res.ok || !res.imported || res.imported.length === 0) {
        if (res.error) set({ toastMessage: res.error });
        return [];
      }

      for (const item of res.imported) {
        if (item.glbBase64) {
          const bin = atob(item.glbBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) {
            bytes[i] = bin.charCodeAt(i);
          }
          registerExternalGlbBytes(item.entry.catalogEntry.id, bytes);
        }
      }
      const importedEntries = res.imported.map((x) => x.entry);
      const allEntries = res.entries ?? [...importedEntries, ...get().localAssetBank];
      registerCustomCatalogProps(allEntries.map((e) => e.catalogEntry));
      const firstTitle =
        get().locale === "id"
          ? importedEntries[0]!.catalogEntry.titleId
          : importedEntries[0]!.catalogEntry.titleEn;
      set((s) => ({
        localAssetBank: allEntries,
        sand3dHydrationTick: s.sand3dHydrationTick + 1,
        toastMessage:
          importedEntries.length === 1
            ? s.locale === "id"
              ? `Aset '${firstTitle}' berhasil masuk ke Pustaka Lokal.`
              : `Imported '${firstTitle}' into Local Asset Library.`
            : s.locale === "id"
              ? `${importedEntries.length} aset 3D berhasil diimpor ke Pustaka Lokal.`
              : `Imported ${importedEntries.length} 3D assets into Local Asset Library.`,
      }));
      return importedEntries;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return [];
    }
  },

  removeLocalBankAsset: async (assetId) => {
    try {
      const res = await studioPostJson<{ ok: boolean; entries: LocalAssetBankEntry[] }>(
        "/__studio/api/asset-bank/remove",
        { id: assetId },
      );
      clearCustomCatalogProps("local_bank");
      registerCustomCatalogProps((res.entries ?? []).map((e) => e.catalogEntry));
      set((s) => ({
        localAssetBank: res.entries ?? s.localAssetBank.filter((e) => e.catalogEntry.id !== assetId),
        toastMessage:
          s.locale === "id"
            ? `Aset '${assetId}' dihapus dari Bank Lokal.`
            : `Removed '${assetId}' from Local Asset Bank.`,
      }));
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
    }
  },

  exportMp4InBrowser: async () => {
    const { scene, wordMap, userChoseDraftExport, isExportingMp4, locale } = get();
    if (!scene || !wordMap || isExportingMp4) return;
    const effectiveExportQuality: StyleQualityTier = userChoseDraftExport ? "draft" : "ultra";
    stageAudioPlayer.stop();
    set({ isPlaying: false, isExportingMp4: true, exportProgressPct: 1 });
    try {
      const { exportEpisodeMp4InBrowser } = await import("../export/BrowserMp4Exporter.js");
      const exportFps = effectiveExportQuality === "draft" ? 30 : 60;
      const out = await exportEpisodeMp4InBrowser({
        scene,
        wordMap,
        quality: effectiveExportQuality,
        fps: exportFps,
        onProgress: (pct) => set({ exportProgressPct: pct }),
      });
      const mb = (out.byteLength / (1024 * 1024)).toFixed(2);
      set({
        isExportingMp4: false,
        exportProgressPct: 0,
        toastMessage:
          locale === "id"
            ? `Video ${out.fileName} (${mb} MB, ${exportFps}fps) berhasil diunduh.`
            : `Downloaded ${out.fileName} (${mb} MB, ${exportFps}fps MP4).`,
      });
    } catch (err) {
      set({
        isExportingMp4: false,
        exportProgressPct: 0,
        toastMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  selectEntity: async (entityId) => {
    set({ selectedEntityId: entityId });
    const { activeSlug, scene, playheadSec, wordMap } = get();
    if (!activeSlug || !scene) return;
    const activeBeat = wordMap?.beats.find(
      (b) => playheadSec >= b.startSec && playheadSec <= b.endSec,
    );
    try {
      await studioPostJson("/__studio/api/active-context", {
        schemaVersion: 1,
        episodeSlug: activeSlug,
        playheadSec: Math.min(180, Math.max(0, playheadSec)),
        activeBeatId: activeBeat?.beatId,
        selectedObjectId: entityId ?? undefined,
        activeStyleId: scene.styleId,
      });
    } catch {
      // Non-blocking context sync
    }
  },

  patchScene: async (operations, options) => {
    const { activeSlug, baseSha256 } = get();
    if (!activeSlug) return false;
    stageAudioPlayer.stop();
    try {
      const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/patch", {
        slug: activeSlug,
        baseSha256,
        unlock: Boolean(options?.unlock),
        operations,
      });
      invalidateEpisodeVoiceCache(activeSlug);
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
        ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
        isPlaying: false,
      });
      warmEpisodeMasterAudio(activeSlug, out.scene, out.wordMap, out.baseSha256);
      return true;
    } catch (err) {
      const msg =
        err instanceof StudioRpcHttpError && err.status === 409
          ? `Conflict (409): ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);
      set({ toastMessage: msg });
      return false;
    }
  },

  replaceScene: async (nextScene) => {
    const { activeSlug, baseSha256 } = get();
    if (!activeSlug) return false;
    stageAudioPlayer.stop();
    try {
      const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/replace", {
        slug: activeSlug,
        baseSha256,
        scene: nextScene,
      });
      invalidateEpisodeVoiceCache(activeSlug);
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
        ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
        isPlaying: false,
        toastMessage: STUDIO_COPY[get().locale].toasts.sceneUpdated,
      });
      warmEpisodeMasterAudio(activeSlug, out.scene, out.wordMap, out.baseSha256);
      return true;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },

  undo: async () => {
    const { activeSlug } = get();
    if (!activeSlug) return;
    stageAudioPlayer.stop();
    const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/undo", {
      slug: activeSlug,
    });
    invalidateEpisodeVoiceCache(activeSlug);
    set({
      scene: out.scene,
      baseSha256: out.baseSha256,
      historyMeta: out.historyMeta,
      wordMap: out.wordMap,
      ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
      isPlaying: false,
    });
    warmEpisodeMasterAudio(activeSlug, out.scene, out.wordMap, out.baseSha256);
  },

  redo: async () => {
    const { activeSlug } = get();
    if (!activeSlug) return;
    stageAudioPlayer.stop();
    const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/redo", {
      slug: activeSlug,
    });
    invalidateEpisodeVoiceCache(activeSlug);
    set({
      scene: out.scene,
      baseSha256: out.baseSha256,
      historyMeta: out.historyMeta,
      wordMap: out.wordMap,
      ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
      isPlaying: false,
    });
    warmEpisodeMasterAudio(activeSlug, out.scene, out.wordMap, out.baseSha256);
  },

  saveAnnotationNote: async ({ kind, boundsNormalized, points, note }) => {
    const { activeSlug, playheadSec, selectedEntityId } = get();
    if (!activeSlug || !note.trim()) return;
    await studioPostJson("/__studio/api/selection", {
      schemaVersion: 1,
      episodeSlug: activeSlug,
      updatedAtIso: new Date().toISOString(),
      annotations: [
        {
          id: `ann-${Date.now()}`,
          atSec: Math.min(180, Math.max(0, Number(playheadSec.toFixed(3)))),
          kind,
          boundsNormalized,
          points,
          hitObjectIds: selectedEntityId ? [selectedEntityId] : [],
          note: note.trim(),
        },
      ],
    });
    set({
      annotationMode: false,
      toastMessage: STUDIO_COPY[get().locale].toasts.annotationSaved,
    });
  },

  saveChannelBrand: async (brand) => {
    const res = await studioPostJson<{ ok: boolean; channelBrand: ChannelBrand }>(
      "/__studio/api/channel-brand",
      brand,
    );
    set({
      channelBrand: res.channelBrand,
      toastMessage: STUDIO_COPY[get().locale].toasts.brandSaved,
    });
  },

  triggerCrewBuild: async () => {
    const {
      activeSlug,
      crewPrompt,
      crewDurationTarget,
      crewAssetPolicy,
      crewCastMode,
      autopilot,
      locale,
    } = get();
    if (!activeSlug) return;
    stageAudioPlayer.stop();
    set({ crewActiveStep: 1, isPlaying: false });
    try {
      const res = await studioPostJson<{
        mode?: string;
        message?: string;
        scene?: SceneDocumentV1;
        baseSha256?: string;
        historyMeta?: UndoMetaState;
        wordMap?: EpisodeWordMap;
        lintSummary?: LintSummaryState;
      }>("/__studio/api/crew/build", {
        slug: activeSlug,
        prompt: crewPrompt.trim() || "Polish visual pacing and camera framing",
        durationTarget: crewDurationTarget,
        assetPolicy: crewAssetPolicy,
        castMode: crewCastMode,
        autopilot,
      });

      if (res.scene && res.baseSha256 && res.historyMeta && res.wordMap) {
        const restingPlayhead =
          res.scene.introTransition === "clay_drop" && res.wordMap.totalDurationSec > 1.1
            ? 0.95
            : 0;
        set({
          crewActiveStep: 6,
          scene: res.scene,
          baseSha256: res.baseSha256,
          historyMeta: res.historyMeta,
          wordMap: res.wordMap,
          ...(res.lintSummary ? { lintSummary: res.lintSummary } : {}),
          playheadSec: restingPlayhead,
          toastMessage:
            locale === "id"
              ? "Adegan 3D & ritme kata berhasil dirakit ke panggung!"
              : "Staged new 3D scene, camera cuts & word timing!",
        });
      } else {
        set({
          crewActiveStep: 6,
          toastMessage:
            res.message ??
            (locale === "id" ? "Instruksi dikirim ke Kru Film AI." : "Dispatched to AI Film Crew."),
        });
      }
    } catch (err) {
      set({
        crewActiveStep: 0,
        toastMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  uploadRecordedBeatVoice: async (beatId, wavBase64) => {
    const { activeSlug, locale } = get();
    if (!activeSlug) return false;
    stageAudioPlayer.stop();
    try {
      const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/episode/record-voice", {
        slug: activeSlug,
        beatId,
        wavBase64,
      });
      invalidateEpisodeVoiceCache(activeSlug);
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
        ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
        isPlaying: false,
        toastMessage:
          locale === "id"
            ? `Rekaman suara ${beatId} tersimpan & diselaraskan ke teks.`
            : `Saved mic voice take for ${beatId} & realigned captions.`,
      });
      return true;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },

  synthesizeNeuralVoice: async (beatId, voiceId) => {
    const { activeSlug, locale } = get();
    if (!activeSlug) return false;
    stageAudioPlayer.stop();
    try {
      const out = await studioPostJson<PatchOrUndoResponse & { engineUsed?: string }>(
        "/__studio/api/episode/synthesize-voice",
        {
          slug: activeSlug,
          beatId,
          voiceId,
        },
      );
      invalidateEpisodeVoiceCache(activeSlug);
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
        ...(out.lintSummary ? { lintSummary: out.lintSummary } : {}),
        isPlaying: false,
        toastMessage:
          locale === "id"
            ? `Suara manusia neural siap untuk ${beatId ?? "seluruh adegan"}.`
            : `Synthesized human neural voice for ${beatId ?? "all beats"}.`,
      });
      return true;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },
}));
