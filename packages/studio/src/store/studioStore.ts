import type {
  ChannelBrand,
  EpisodeWordMap,
  SceneDocumentV1,
  ScenePatchOperation,
  StylePackManifest,
} from "@mehan-studio/schema";
import type { StyleQualityTier } from "@mehan-studio/styles";
import { create } from "zustand";
import { STUDIO_COPY, type StudioLocale } from "../i18n/copy.js";
import { StudioRpcHttpError, studioGetJson, studioPostJson } from "../security/studioRpcClient.js";

export type StudioTabId = "studio" | "films" | "styles-brand" | "guides" | "settings";
export type StudioTheme = "light" | "dark";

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
  mode: "antigravity" | "standalone_queue";
  connected: boolean;
  lsAddress?: string;
}

interface StudioApiStatePayload {
  episodes: string[];
  activeSlug: string;
  scene: SceneDocumentV1 | null;
  baseSha256: string;
  wordMap: EpisodeWordMap | null;
  historyMeta: UndoMetaState;
  lintSummary: LintSummaryState;
  channelBrand: ChannelBrand;
  stylePacks: StylePackCardInfo[];
  agyStatus: AgyBridgeStatus;
}

interface PatchOrUndoResponse {
  scene: SceneDocumentV1;
  baseSha256: string;
  historyMeta: UndoMetaState;
  wordMap: EpisodeWordMap;
}

export interface StudioStoreState {
  loading: boolean;
  locale: StudioLocale;
  theme: StudioTheme;
  activeTab: StudioTabId;

  episodes: string[];
  activeSlug: string;
  scene: SceneDocumentV1 | null;
  baseSha256: string;
  wordMap: EpisodeWordMap | null;
  historyMeta: UndoMetaState;
  lintSummary: LintSummaryState;
  channelBrand: ChannelBrand | null;
  stylePacks: StylePackCardInfo[];
  agyStatus: AgyBridgeStatus;

  playheadSec: number;
  isPlaying: boolean;
  quality: StyleQualityTier;
  safeZoneVisible: boolean;
  annotationMode: boolean;
  selectedEntityId: string | null;

  autopilot: boolean;
  crewPrompt: string;
  crewActiveStep: number;
  byoaiOpen: boolean;
  toastMessage: string | null;

  setLocale: (locale: StudioLocale) => void;
  setTheme: (theme: StudioTheme) => void;
  setActiveTab: (tab: StudioTabId) => void;
  setPlayheadSec: (sec: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setQuality: (quality: StyleQualityTier) => void;
  setSafeZoneVisible: (visible: boolean) => void;
  setAnnotationMode: (active: boolean) => void;
  setAutopilot: (on: boolean) => void;
  setCrewPrompt: (text: string) => void;
  setByoaiOpen: (open: boolean) => void;
  showToast: (msg: string | null) => void;

  loadState: (slug?: string) => Promise<void>;
  selectEntity: (entityId: string | null) => Promise<void>;
  patchScene: (operations: ScenePatchOperation[], options?: { unlock?: boolean }) => Promise<boolean>;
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
}

export const useStudioStore = create<StudioStoreState>((set, get) => ({
  loading: true,
  locale: "en",
  theme: "light",
  activeTab: "studio",

  episodes: [],
  activeSlug: "",
  scene: null,
  baseSha256: "",
  wordMap: null,
  historyMeta: { cursor: 0, count: 0 },
  lintSummary: { ok: true, errorCount: 0, warnCount: 0 },
  channelBrand: null,
  stylePacks: [],
  agyStatus: { mode: "standalone_queue", connected: false },

  playheadSec: 0,
  isPlaying: false,
  quality: "draft",
  safeZoneVisible: true,
  annotationMode: false,
  selectedEntityId: null,

  autopilot: true,
  crewPrompt: "",
  crewActiveStep: 0,
  byoaiOpen: false,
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
    }
    set({ theme });
  },

  setActiveTab: (activeTab) => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
    set({ activeTab });
  },
  setPlayheadSec: (playheadSec) => set({ playheadSec: Math.max(0, playheadSec) }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setQuality: (quality) => set({ quality }),
  setSafeZoneVisible: (safeZoneVisible) => set({ safeZoneVisible }),
  setAnnotationMode: (annotationMode) => set({ annotationMode }),
  setAutopilot: (autopilot) => set({ autopilot }),
  setCrewPrompt: (crewPrompt) => set({ crewPrompt }),
  setByoaiOpen: (byoaiOpen) => set({ byoaiOpen }),
  showToast: (toastMessage) => set({ toastMessage }),

  loadState: async (slug?: string) => {
    set({ loading: true });
    try {
      const qs = slug ? `?slug=${encodeURIComponent(slug)}` : "";
      const payload = await studioGetJson<StudioApiStatePayload>(`/__studio/api/state${qs}`);
      const totalDur = payload.wordMap?.totalDurationSec ?? 0;
      const restingPlayhead =
        payload.scene?.introTransition === "clay_drop" && totalDur > 1.1
          ? 0.95
          : 0;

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
        stylePacks: payload.stylePacks,
        agyStatus: payload.agyStatus,
        playheadSec: restingPlayhead,
        isPlaying: false,
      });
    } catch (err) {
      set({
        loading: false,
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
    try {
      const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/patch", {
        slug: activeSlug,
        baseSha256,
        unlock: Boolean(options?.unlock),
        operations,
      });
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
      });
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
    try {
      const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/replace", {
        slug: activeSlug,
        baseSha256,
        scene: nextScene,
      });
      set({
        scene: out.scene,
        baseSha256: out.baseSha256,
        historyMeta: out.historyMeta,
        wordMap: out.wordMap,
        toastMessage: STUDIO_COPY[get().locale].toasts.sceneUpdated,
      });
      return true;
    } catch (err) {
      set({ toastMessage: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },

  undo: async () => {
    const { activeSlug } = get();
    if (!activeSlug) return;
    const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/undo", {
      slug: activeSlug,
    });
    set({
      scene: out.scene,
      baseSha256: out.baseSha256,
      historyMeta: out.historyMeta,
      wordMap: out.wordMap,
    });
  },

  redo: async () => {
    const { activeSlug } = get();
    if (!activeSlug) return;
    const out = await studioPostJson<PatchOrUndoResponse>("/__studio/api/scene/redo", {
      slug: activeSlug,
    });
    set({
      scene: out.scene,
      baseSha256: out.baseSha256,
      historyMeta: out.historyMeta,
      wordMap: out.wordMap,
    });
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
    const { activeSlug, crewPrompt, autopilot } = get();
    if (!activeSlug) return;
    set({ crewActiveStep: 1 });
    try {
      const res = await studioPostJson<{
        dispatched: boolean;
        channel: string;
        message: string;
      }>("/__studio/api/crew/build", {
        slug: activeSlug,
        prompt: crewPrompt.trim() || "Polish visual pacing and camera framing",
        autopilot,
      });
      set({
        crewActiveStep: 6,
        toastMessage: res.message,
      });
    } catch (err) {
      set({
        crewActiveStep: 0,
        toastMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },
}));
