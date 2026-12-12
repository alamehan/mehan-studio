import {
  clearCustomCatalogProps,
  clearCustomMotionClips,
  findCatalogProp,
  registerCustomCatalogProps,
  registerCustomMotionLibraries,
} from "@mehan-studio/assets-core";
import { ensureCatalogGlbLibrary, getRawGlbBytesForAssetSync, registerExternalGlbBytes } from "@mehan-studio/engine";
import {
  alignEpisodeBeats,
  applyFoundryPatch,
  autoSnapAuthoringToGround,
  buildFlagshipShowcaseTemplates,
  buildFilmWithSculpts,
  intakeFilmIntent,
  buildMigrationTableFromStrictSpec,
  classifyExternalAiJsonPayload,
  classifyUniversalAiReply,
  type CompiledFoundryBankRecord,
  compileAuthoringToStrictSpec,
  compileDeclarativeFoundryPayloadToBankRecords,
  compileDeclarativeFoundrySpecToBankRecord,
  compileExternalGlbBytesToBankRecord,
  compileSand3dBundleToBankRecord,
  computeSand3dRuntimeAssetId,
  convertSand3dUsdaToGlb,
  DeclarativeFoundrySpecSchema,
  decodeWavToStereo,
  filmOptionsFromBody,
  intakeReportOf,
  slugFromTitle,
  parseStoredFilmIntent,
  extractJsonFromAiReply,
  formatJointTableForPrompt5,
  type KokoroVoiceId,
  type LocalAssetBankEntry,
  LocalAssetBankEntrySchema,
  parseMotionLibraryPayload,
  promoteAssetPartToJoint,
  resolveAndCompileSand3dAsset,
  resolveAndPinSand3dToBankRecord,
  runMathSafeZoneLinter,
  runRetentionGate,
  type Sand3dDatasetShortId,
  sanitizeLocalBankAssetId,
  searchSand3dHub,
  selectKokoroVoiceForBeat,
  type StereoAudioBuffer,
  synthesizeDeterministicDraftSpeech,
  synthesizeKokoroNeuralInBrowser,
  validateStrictFoundrySpec,
} from "@mehan-studio/pipeline/browser";
import { browserScultaCompilerOrNull } from "../viewport/scultaBrowser.js";
import {
  type ChannelBrand,
  ChannelBrandSchema,
  computeSceneSha256,
  type EpisodeWordMap,
  type FilmIntentV2,
  type FilmIntentV3,
  type MotionLibraryV1,
  MotionLibraryV1Schema,
  normalizeScenePath,
  patchSceneDocument,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type ScenePatchOperation,
  type StoryBriefV1,
  StoryBriefV1Schema,
  type WorldKitV1,
  WorldKitV1Schema,
} from "@mehan-studio/schema";
import { BUILTIN_STYLE_PACKS } from "@mehan-studio/styles";
import { expectedVoiceId, exportBeatVoices, fetchAndDecodeBeatWav, getBeatTimings, getVoiceCacheRevision, setCustomBeatAudio } from "../audio/BeatVoiceStore.js";
import {
  collectReferencedAssetIds,
  decodeMehanProject,
  encodeMehanProject,
  MEHAN_PROJECT_EXTENSION,
  MEHAN_PROJECT_FORMAT,
  MEHAN_PROJECT_VERSION,
  MehanProjectFileError,
  type MehanProjectEpisode,
  type MehanProjectFileV1,
  uniqueSlug,
} from "../storage/mehanProjectFile.js";
import { kvGet, kvSet, migrateFromLocalStorage } from "../storage/projectStore.js";

interface StoredEpisodeRecord {
  slug: string;
  history: SceneDocumentV1[];
  cursor: number; // 1-based index into history (1..20)
  storyBrief?: StoryBriefV1 | null;
  worldKit?: WorldKitV1 | null;
  /** v3; films saved before v3 keep their v2 intent (read through `parseStoredFilmIntent`). */
  filmIntent?: FilmIntentV3 | FilmIntentV2 | null;
}

interface StaticWorkspaceDb {
  schemaVersion: 1;
  channelBrand: ChannelBrand;
  episodes: Record<string, StoredEpisodeRecord>;
}

const STORAGE_KEY = "mehan-studio-static-ws-v5";
const LEGACY_STORAGE_KEYS = ["mehan-studio-static-ws-v4", "mehan-studio-static-ws-v3"] as const;

function computeStaticLintSummary(scene: SceneDocumentV1, wordMap: EpisodeWordMap) {
  const sp = runMathSafeZoneLinter(scene, wordMap);
  const rt = runRetentionGate(scene, wordMap);
  const all = [...sp.diagnostics, ...rt.diagnostics];
  return {
    ok: sp.ok && rt.ok,
    errorCount: all.filter((d) => d.severity === "error").length,
    warnCount: all.filter((d) => d.severity === "warn").length,
  };
}

// Alignment reads only the beats, the slug, the length cap and the voices: an edit that changes
// none of them (moving a prop, the camera, the look) reuses the last word map.
const wordMapMemo = new Map<string, EpisodeWordMap>();

async function alignSceneInBrowserAsync(slug: string, scene: SceneDocumentV1): Promise<EpisodeWordMap> {
  const key = `${slug}|${getVoiceCacheRevision()}|${scene.episodeSlug}|${scene.maxDurationSec ?? ""}|${JSON.stringify(scene.beats)}`;
  const hit = wordMapMemo.get(key);
  if (hit) return hit;
  const wm = await alignSceneUncached(slug, scene);
  if (wordMapMemo.size >= 16) wordMapMemo.delete(wordMapMemo.keys().next().value!);
  wordMapMemo.set(key, wm);
  return wm;
}

async function alignSceneUncached(slug: string, scene: SceneDocumentV1): Promise<EpisodeWordMap> {
  const beatAudios = new Map<string, StereoAudioBuffer>();
  for (let idx = 0; idx < scene.beats.length; idx += 1) {
    const b = scene.beats[idx]!;
    const realWav = await fetchAndDecodeBeatWav(slug, b, "", expectedVoiceId(scene, idx));
    beatAudios.set(
      b.id,
      realWav ??
        synthesizeDeterministicDraftSpeech({
          rawScript: b.rawScript,
          voicePitchHz: idx === 0 ? 138 : 152,
          sampleRate: 24000,
        }),
    );
  }
  return alignEpisodeBeats({ scene, beatAudios, beatTimings: getBeatTimings(slug, scene) }).wordMap;
}

function createInitialStaticDb(): StaticWorkspaceDb {
  const episodes: Record<string, StoredEpisodeRecord> = {};
  for (const tpl of buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: true })) {
    episodes[tpl.slug] = {
      slug: tpl.slug,
      history: [tpl.scene],
      cursor: 1,
      storyBrief: tpl.storyBrief,
      worldKit: tpl.worldKit,
    };
  }
  return {
    schemaVersion: 1,
    channelBrand: ChannelBrandSchema.parse({
      schemaVersion: 1,
      channelName: "Mehan Studio",
      defaultStyleId: "cinema-3d",
      defaultCanvasFormat: "16:9",
      defaultEpisodeLang: "en",
      watermarkHandle: "@mehanstudio",
    }),
    episodes,
  };
}

/**
 * Rebuild the workspace from `localStorage` snapshots. The current-revision snapshot is
 * used as-is (it already holds the user's edits to showcase templates); older revisions
 * only contribute user-created episodes that the fresh seed does not already provide.
 */
function mergeLegacyWorkspaces(
  legacyValues: ReadonlyArray<{ key: string; value: unknown }>,
): StaticWorkspaceDb | undefined {
  const current = legacyValues.find((v) => v.key === STORAGE_KEY)?.value as StaticWorkspaceDb | undefined;
  const base =
    current?.episodes && Object.keys(current.episodes).length > 0 ? current : createInitialStaticDb();
  for (const { key, value } of legacyValues) {
    if (key === STORAGE_KEY) continue;
    const legacy = value as Partial<StaticWorkspaceDb> | null;
    if (!legacy?.episodes || typeof legacy.episodes !== "object") continue;
    for (const [epSlug, epRec] of Object.entries(legacy.episodes)) {
      if (epRec && !(epSlug in base.episodes)) base.episodes[epSlug] = epRec;
    }
  }
  return base;
}

// The workspace stays in memory between requests (reading the whole store back on every edit
// cost more than the edit). Another tab that saves tells this one to read it again.
let memoryDb: StaticWorkspaceDb | null = null;
const dbChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("mehan-studio-db") : null;
if (dbChannel) {
  dbChannel.onmessage = () => {
    memoryDb = null;
  };
}

async function loadDb(): Promise<StaticWorkspaceDb> {
  if (memoryDb) return memoryDb;
  memoryDb = await readDb();
  return memoryDb;
}

async function readDb(): Promise<StaticWorkspaceDb> {
  const stored = await kvGet<StaticWorkspaceDb>(STORAGE_KEY);
  if (stored?.episodes && Object.keys(stored.episodes).length > 0) return stored;
  // First run on this device (or after an upgrade): pull data out of localStorage.
  const migrated = await migrateFromLocalStorage(
    STORAGE_KEY,
    [STORAGE_KEY, ...LEGACY_STORAGE_KEYS],
    (values) => mergeLegacyWorkspaces(values),
  );
  if (migrated) return migrated;
  const seeded = createInitialStaticDb();
  await kvSet(STORAGE_KEY, seeded);
  return seeded;
}

/** Persist the workspace. Rejects with a clear error when the device is out of space. */
async function saveDb(db: StaticWorkspaceDb): Promise<void> {
  try {
    await kvSet(STORAGE_KEY, db);
  } catch (err) {
    // Not saved: the next request reads what is really stored.
    memoryDb = null;
    throw err;
  }
  memoryDb = db;
  dbChannel?.postMessage("saved");
}

function pushHistory(rec: StoredEpisodeRecord, nextDoc: SceneDocumentV1): void {
  const truncated = rec.history.slice(0, rec.cursor);
  truncated.push(nextDoc);
  if (truncated.length > 20) {
    truncated.shift();
  }
  rec.history = truncated;
  rec.cursor = rec.history.length;
}

function readAtSegments(obj: unknown, segs: readonly string[]): unknown {
  let cur: unknown = obj;
  for (const s of segs) {
    if (cur === null || typeof cur !== "object") return undefined;
    if (Array.isArray(cur)) {
      cur = cur[Number(s)];
    } else {
      cur = (cur as Record<string, unknown>)[s];
    }
  }
  return cur;
}

function resolvePreviewUrl(styleId: string): string {
  return `./previews/${styleId}.webp`;
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

interface StaticIdbBankRecord {
  id: string;
  entry: LocalAssetBankEntry;
  glbBase64: string;
  authoringSpec?: Record<string, unknown>;
}

const IDB_BANK_DB_NAME = "ms-static-asset-bank-v1";
const IDB_BANK_STORE = "entries";
const STATIC_MOTION_STORAGE_KEY = "ms-static-motion-bank-v1";
const memoryFallbackBank = new Map<string, StaticIdbBankRecord>();
async function loadStaticMotionLibraries(): Promise<MotionLibraryV1[]> {
  const stored =
    (await kvGet<unknown[]>(STATIC_MOTION_STORAGE_KEY)) ??
    (await migrateFromLocalStorage<unknown[]>(STATIC_MOTION_STORAGE_KEY, [STATIC_MOTION_STORAGE_KEY], (values) =>
      Array.isArray(values[0]?.value) ? (values[0]!.value as unknown[]) : undefined,
    )) ??
    [];
  const libs: MotionLibraryV1[] = [];
  for (const item of stored) {
    const parsed = MotionLibraryV1Schema.safeParse(item);
    if (parsed.success) libs.push(parsed.data);
  }
  return libs;
}

async function saveStaticMotionLibraries(libs: MotionLibraryV1[]): Promise<void> {
  await kvSet(STATIC_MOTION_STORAGE_KEY, libs);
}

function openStaticBankIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_BANK_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_BANK_STORE)) {
          db.createObjectStore(IDB_BANK_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadStaticBankRecords(): Promise<StaticIdbBankRecord[]> {
  const idb = await openStaticBankIdb();
  if (!idb) return [...memoryFallbackBank.values()];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_BANK_STORE, "readonly");
      const req = tx.objectStore(IDB_BANK_STORE).getAll();
      req.onsuccess = () => {
        idb.close();
        const items = Array.isArray(req.result) ? (req.result as StaticIdbBankRecord[]) : [];
        resolve(items);
      };
      req.onerror = () => {
        idb.close();
        resolve([...memoryFallbackBank.values()]);
      };
    } catch {
      idb.close();
      resolve([...memoryFallbackBank.values()]);
    }
  });
}

async function putStaticBankRecord(rec: StaticIdbBankRecord): Promise<void> {
  memoryFallbackBank.set(rec.id, rec);
  const idb = await openStaticBankIdb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_BANK_STORE, "readwrite");
      tx.objectStore(IDB_BANK_STORE).put(rec);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

async function deleteStaticBankRecord(id: string): Promise<void> {
  memoryFallbackBank.delete(id);
  const idb = await openStaticBankIdb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_BANK_STORE, "readwrite");
      tx.objectStore(IDB_BANK_STORE).delete(id);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

export async function handleStaticStudioGet<T>(pathUrl: string): Promise<T> {
  const db = await loadDb();
  const parsed = new URL(pathUrl, "https://static.mehan.local");

  if (parsed.pathname === "/__studio/api/asset-bank") {
    const recs = await loadStaticBankRecords();
    const entries = recs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    for (const r of recs) {
      registerExternalGlbBytes(r.id, base64ToUint8(r.glbBase64));
    }
    return { ok: true, entries } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/asset-bank/glb") {
    const id = (parsed.searchParams.get("id") ?? "").trim();
    const recs = await loadStaticBankRecords();
    const found = recs.find((r) => r.id === id);
    if (!found) {
      throw new Error(`Static Local Asset Bank GLB '${id}' not found.`);
    }
    return { ok: true, id, glbBase64: found.glbBase64 } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/asset-bank/spec") {
    const id = (parsed.searchParams.get("id") ?? "").trim();
    const recs = await loadStaticBankRecords();
    const found = recs.find((r) => r.id === id);
    if (!found?.authoringSpec) {
      return { ok: true, id, authoringSpec: null } as unknown as T;
    }
    try {
      const strictRaw = compileAuthoringToStrictSpec(found.authoringSpec);
      const strictSpec = DeclarativeFoundrySpecSchema.parse(strictRaw);
      const validation = validateStrictFoundrySpec(strictSpec);
      const jointTableText = formatJointTableForPrompt5(
        strictSpec,
        validation.restDimensions[1] || 0.5,
      );
      const migrationTable = buildMigrationTableFromStrictSpec(strictSpec);
      return {
        ok: true,
        id,
        authoringSpec: found.authoringSpec,
        strictSpec,
        validation,
        jointTableText,
        migrationTable,
      } as unknown as T;
    } catch (err) {
      return {
        ok: true,
        id,
        authoringSpec: found.authoringSpec,
        error: err instanceof Error ? err.message : String(err),
      } as unknown as T;
    }
  }

  if (parsed.pathname === "/__studio/api/sand3d-packs/stats") {
    return {
      ok: true,
      stats: {
        packsDir: "",
        shardCount: 0,
        totalAssets: 0,
        totalPackBytes: 0,
        totalRawGlbBytes: 0,
        shards: [],
      },
    } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/sand3d-packs/search") {
    return {
      ok: true,
      totalMatches: 0,
      totalVaultAssets: 0,
      shardCount: 0,
      items: [],
      hits: [],
    } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/sand3d/search") {
    const query = (parsed.searchParams.get("q") ?? "").trim();
    const dsParam = parsed.searchParams.get("dataset") ?? "";
    const articulated = parsed.searchParams.get("articulated") === "1";
    const hits = await searchSand3dHub({
      query,
      datasets: dsParam ? [dsParam as Sand3dDatasetShortId] : undefined,
      preferArticulated: articulated,
      limit: 18,
    });
    return { ok: true, hits } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/pipeline/state") {
    const slug = (parsed.searchParams.get("slug") ?? "").trim();
    const rec = db.episodes[slug];
    if (!rec) throw new Error("Episode not found.");
    const scene = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const storyBrief = rec.storyBrief ?? null;
    const worldKit = rec.worldKit ?? scene.environment.worldKit ?? null;
    const bankRecs = await loadStaticBankRecords();
    const totalBeats = scene.beats.length;
    return {
      ok: true,
      slug,
      storyBrief,
      worldKit,
      filmIntent: rec.filmIntent ?? null,
      hasScene: true,
      voicedBeats: totalBeats,
      totalBeats,
      assetBankCount: bankRecs.length,
      stages: {
        story: storyBrief ? "ready" : "inferred",
        world: worldKit ? "ready" : "inferred",
        assets: "ready",
        scene: "ready",
        voice: totalBeats > 0 ? "ready" : "pending",
        qa: "ready",
      },
    } as unknown as T;
  }

  // Voice first: once the film's voices are made, its word map is aligned to them again.
  if (parsed.pathname === "/__studio/api/word-map") {
    const slug = parsed.searchParams.get("slug") ?? "";
    const rec = db.episodes[slug];
    if (!rec) throw new Error(`Film "${slug}" not found.`);
    const scene = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    return { ok: true, baseSha256: computeSceneSha256(scene), wordMap: await alignSceneInBrowserAsync(slug, scene) } as unknown as T;
  }

  if (parsed.pathname === "/__studio/api/state") {
    const slugs = Object.keys(db.episodes).sort((a, b) => {
      if (a === "alamehan-sand-locomotive") return -1;
      if (b === "alamehan-sand-locomotive") return 1;
      return a.localeCompare(b);
    });
    const requestedSlug = parsed.searchParams.get("slug") || slugs[0] || "";
    const rec = db.episodes[requestedSlug];
    const scene = rec ? SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]) : null;
    const wordMap = scene ? await alignSceneInBrowserAsync(requestedSlug, scene) : null;
    let lintSummary = { ok: true, errorCount: 0, warnCount: 0 };
    if (scene && wordMap) {
      lintSummary = computeStaticLintSummary(scene, wordMap);
    }

    const bankRecs = await loadStaticBankRecords();
    const bankEntries = bankRecs.map((r) => r.entry);
    registerCustomCatalogProps(bankEntries.map((e) => e.catalogEntry));
    for (const r of bankRecs) {
      registerExternalGlbBytes(r.id, base64ToUint8(r.glbBase64));
    }
    const motionLibs = await loadStaticMotionLibraries();
    clearCustomMotionClips();
    registerCustomMotionLibraries(motionLibs);

    return {
      serverBuildStamp: "iteration-v3.0",
      episodes: slugs,
      activeSlug: requestedSlug,
      scene,
      baseSha256: scene ? computeSceneSha256(scene) : "",
      wordMap,
      historyMeta: rec ? { cursor: rec.cursor, count: rec.history.length } : { cursor: 0, count: 0 },
      lintSummary,
      channelBrand: db.channelBrand,
      localAssetBank: bankEntries,
      customMotionLibraries: motionLibs,
      sand3dPackStats: {
        packsDir: "",
        shardCount: 0,
        totalAssets: 0,
        totalPackBytes: 0,
        totalRawGlbBytes: 0,
        shards: [],
      },
      scenePackCatalogProps: [],
      stylePacks: BUILTIN_STYLE_PACKS.map((p) => ({
        ...p.manifest,
        previewUrl: resolvePreviewUrl(p.manifest.id),
      })),
      agyStatus: { mode: "standalone_queue", connected: false },
    } as unknown as T;
  }

  throw new Error(`Unsupported static GET endpoint: ${parsed.pathname}`);
}

export async function handleStaticStudioPost<T>(
  pathUrl: string,
  rawBody: unknown,
  HttpErrorCtor: new (status: number, payload: Record<string, unknown>) => Error,
): Promise<T> {
  try {
    return await handleStaticStudioPostInner<T>(pathUrl, rawBody, HttpErrorCtor);
  } catch (err) {
    // A failed request may have changed the in-memory workspace without saving it.
    memoryDb = null;
    throw err;
  }
}

async function handleStaticStudioPostInner<T>(
  pathUrl: string,
  rawBody: unknown,
  HttpErrorCtor: new (status: number, payload: Record<string, unknown>) => Error,
): Promise<T> {
  const db = await loadDb();
  const body = (rawBody ?? {}) as Record<string, unknown>;

  if (pathUrl === "/__studio/api/scene/patch") {
    const slug = String(body.slug ?? "");
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });
    const current = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    try {
      const patched = patchSceneDocument(
        current,
        (body.operations as ScenePatchOperation[]) ?? [],
        {
          baseSha256: typeof body.baseSha256 === "string" ? body.baseSha256 : undefined,
          unlock: Boolean(body.unlock),
        },
      );
      pushHistory(rec, patched.document);
      await saveDb(db);
      const wm = await alignSceneInBrowserAsync(slug, patched.document);
      return {
        scene: patched.document,
        baseSha256: patched.nextSha256,
        historyMeta: { cursor: rec.cursor, count: rec.history.length },
        wordMap: wm,
        lintSummary: computeStaticLintSummary(patched.document, wm),
      } as unknown as T;
    } catch (err) {
      throw new HttpErrorCtor(409, { error: err instanceof Error ? err.message : String(err) });
    }
  }

  if (pathUrl === "/__studio/api/scene/replace") {
    const slug = String(body.slug ?? "");
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });
    const current = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const currentSha = computeSceneSha256(current);
    if (typeof body.baseSha256 === "string" && body.baseSha256 !== currentSha) {
      throw new HttpErrorCtor(409, { error: "Scene baseSha256 conflict." });
    }
    const nextDoc = SceneDocumentV1Schema.parse(body.scene);
    if (!body.unlock && current.userLockedPaths.length > 0) {
      for (const locked of current.userLockedPaths) {
        const segs = normalizeScenePath(locked);
        if (
          JSON.stringify(readAtSegments(current, segs)) !==
          JSON.stringify(readAtSegments(nextDoc, segs))
        ) {
          throw new HttpErrorCtor(409, {
            error: `Refusing to overwrite user-locked path '${locked}'.`,
          });
        }
      }
    }
    pushHistory(rec, nextDoc);
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, nextDoc);
    return {
      scene: nextDoc,
      baseSha256: computeSceneSha256(nextDoc),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(nextDoc, wm),
    } as unknown as T;
  }

  if (
    pathUrl === "/__studio/api/scene/undo" ||
    pathUrl === "/__studio/api/scene/redo" ||
    pathUrl === "/__studio/api/undo" ||
    pathUrl === "/__studio/api/redo"
  ) {
    const slug = String(body.slug ?? "");
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });
    if (pathUrl.endsWith("/undo") && rec.cursor > 1) rec.cursor -= 1;
    if (pathUrl.endsWith("/redo") && rec.cursor < rec.history.length) rec.cursor += 1;
    await saveDb(db);
    const doc = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const wm = await alignSceneInBrowserAsync(slug, doc);
    return {
      scene: doc,
      baseSha256: computeSceneSha256(doc),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(doc, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/episode/create") {
    // A plain idea with no AI: a draft intent, compiled like every other film.
    const rawSlug = String(body.slug ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const slug = rawSlug || `film-${Date.now().toString(36)}`;
    const bankRecs = await loadStaticBankRecords();
    const extraLocalCatalogProps = bankRecs.map((r) => r.entry.catalogEntry);
    registerCustomCatalogProps(extraLocalCatalogProps);
    const opts = filmOptionsFromBody(body);
    const built = await buildFilmWithSculpts({
      slug,
      idea: String(body.prompt ?? "").slice(0, 4000),
      ...opts,
      assetPolicy: opts.assetPolicy ?? db.channelBrand.defaultAssetPolicy ?? "smart_hybrid",
      extraLocalCatalogProps,
    }, browserScultaCompilerOrNull);
    if (!built.ok) throw new HttpErrorCtor(400, { error: built.intake.errors[0] ?? "The idea could not become a film.", intake: intakeReportOf(built.intake) });
    const { film } = built;
    const scene = SceneDocumentV1Schema.parse({ ...film.scene, episodeSlug: slug });
    const rec: StoredEpisodeRecord = { slug, history: [scene], cursor: 1 };
    rec.storyBrief = { ...film.storyBrief, episodeSlug: slug };
    rec.worldKit = film.worldKit;
    rec.filmIntent = film.intent;
    db.episodes[slug] = rec;
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, scene);
    return {
      ok: true,
      slug,
      scene,
      ir: film.ir,
      report: film.report,
      warnings: film.report.warnings,
      baseSha256: computeSceneSha256(scene),
      historyMeta: { cursor: 1, count: 1 },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(scene, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/crew/build") {
    // Re-build the film: its stored intent is compiled again with the new options (an older film
    // without one is drafted from the prompt). Manual locks are re-applied on top.
    const slug = String(body.slug ?? "");
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });
    const current = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const bankRecs = await loadStaticBankRecords();
    const extraLocalCatalogProps = bankRecs.map((r) => r.entry.catalogEntry);
    registerCustomCatalogProps(extraLocalCatalogProps);
    const opts = filmOptionsFromBody(body);
    const built = await buildFilmWithSculpts({
      slug,
      storedIntent: rec.filmIntent,
      idea: String(body.prompt ?? "").trim() || current.title || slug,
      ...opts,
      assetPolicy: opts.assetPolicy ?? current.assetPolicy ?? "smart_hybrid",
      extraLocalCatalogProps,
    }, browserScultaCompilerOrNull);
    if (!built.ok) throw new HttpErrorCtor(400, { error: built.intake.errors[0] ?? "The film could not be re-built.", intake: intakeReportOf(built.intake) });
    const { film } = built;
    let nextDoc = SceneDocumentV1Schema.parse({ ...film.scene, episodeSlug: slug });
    for (const locked of current.userLockedPaths) {
      const lockedVal = readAtSegments(current, normalizeScenePath(locked));
      if (lockedVal === undefined) continue;
      try {
        nextDoc = patchSceneDocument(nextDoc, [{ path: locked, value: lockedVal }], { unlock: true }).document;
      } catch {
        film.report.warnings.push(`The manual edit at ${locked} no longer fits the re-built film and was not kept.`);
      }
    }
    pushHistory(rec, nextDoc);
    rec.storyBrief = { ...film.storyBrief, episodeSlug: slug };
    rec.worldKit = film.worldKit;
    rec.filmIntent = film.intent;
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, nextDoc);
    return {
      ok: true,
      mode: "staged",
      scene: nextDoc,
      ir: film.ir,
      report: film.report,
      warnings: film.report.warnings,
      baseSha256: computeSceneSha256(nextDoc),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(nextDoc, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/episode/record-voice") {
    const slug = String(body.slug ?? "");
    const beatId = String(body.beatId ?? "");
    const wavBase64 = String(body.wavBase64 ?? "");
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });
    const decoded = decodeWavToStereo(base64ToUint8(wavBase64));
    const current = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const recordedBeat = current.beats.find((b) => b.id === beatId);
    setCustomBeatAudio(slug, beatId, decoded, recordedBeat?.rawScript ?? "*");
    const nextDoc = SceneDocumentV1Schema.parse({
      ...current,
      beats: current.beats.map((b) =>
        b.id === beatId ? { ...b, recordedAudioPath: `audio/${beatId}.wav` } : b,
      ),
    });
    pushHistory(rec, nextDoc);
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, nextDoc);
    return {
      ok: true,
      scene: nextDoc,
      baseSha256: computeSceneSha256(nextDoc),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(nextDoc, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/episode/synthesize-voice") {
    const slug = String(body.slug ?? "");
    const beatId = typeof body.beatId === "string" ? body.beatId : undefined;
    const voiceOverride = typeof body.voiceId === "string" ? (body.voiceId as KokoroVoiceId) : undefined;
    const rec = db.episodes[slug];
    if (!rec) throw new HttpErrorCtor(404, { error: "Episode not found." });

    const current = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
    const nextBeats = [...current.beats];
    let engineUsed: "kokoro-82m-onnx" | "draft-fallback" = "kokoro-82m-onnx";

    for (let i = 0; i < nextBeats.length; i += 1) {
      const b = nextBeats[i]!;
      if (beatId && b.id !== beatId) continue;
      const chosenVoice = voiceOverride ?? selectKokoroVoiceForBeat(current, b, i);
      try {
        const synth = await synthesizeKokoroNeuralInBrowser({
          rawScript: b.rawScript,
          lang: current.episodeLang,
          voiceId: chosenVoice,
          speed: current.speechSpeed ?? (current.episodeLang.startsWith("id") ? 0.96 : 1.0),
        });
        setCustomBeatAudio(slug, b.id, synth.audio, b.rawScript);
        nextBeats[i] = { ...b, recordedAudioPath: `audio/${b.id}.wav` };
      } catch {
        engineUsed = "draft-fallback";
      }
    }

    const nextDoc = SceneDocumentV1Schema.parse({ ...current, beats: nextBeats });
    pushHistory(rec, nextDoc);
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, nextDoc);
    return {
      ok: true,
      engineUsed,
      scene: nextDoc,
      baseSha256: computeSceneSha256(nextDoc),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(nextDoc, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/intent/apply") {
    // Film Intent from any AI path (BYOAI paste, API key reply, agent) → Film Compiler → film.
    const reply: unknown = typeof body.reply === "string" ? body.reply : body.intent;
    if (reply === undefined || reply === null || reply === "") {
      throw new HttpErrorCtor(400, { error: "Paste the AI reply first." });
    }
    const targetSlug = typeof body.slug === "string" ? body.slug.trim() : "";
    const existing = targetSlug ? db.episodes[targetSlug] : undefined;
    const bankRecs = await loadStaticBankRecords();
    const extraLocalCatalogProps = bankRecs.map((r) => r.entry.catalogEntry);
    registerCustomCatalogProps(extraLocalCatalogProps);
    const opts = filmOptionsFromBody(body);
    const intakeOnly = intakeFilmIntent(reply, {
      ...(opts.lang ? { lang: opts.lang } : {}),
      ...(opts.aspect ? { aspect: opts.aspect } : {}),
      ...(opts.duration ? { duration: opts.duration } : {}),
      ...(typeof body.idea === "string" ? { idea: body.idea.slice(0, 2000) } : {}),
    });
    if (!intakeOnly.ok || !intakeOnly.intent) return { ok: false, intake: intakeReportOf(intakeOnly) } as unknown as T;
    const slug = existing ? existing.slug : uniqueSlug(slugFromTitle(intakeOnly.intent.title), (s) => s in db.episodes);
    const built = await buildFilmWithSculpts({
      slug,
      intent: intakeOnly.intent,
      ...opts,
      assetPolicy: opts.assetPolicy ?? db.channelBrand.defaultAssetPolicy ?? "smart_hybrid",
      extraLocalCatalogProps,
      ...(existing ? { baseScene: SceneDocumentV1Schema.parse(existing.history[existing.cursor - 1]) } : {}),
    }, browserScultaCompilerOrNull);
    if (!built.ok) return { ok: false, intake: intakeReportOf(built.intake) } as unknown as T;
    const { film } = built;
    const scene = SceneDocumentV1Schema.parse({ ...film.scene, episodeSlug: slug });
    let rec: StoredEpisodeRecord;
    if (existing) {
      rec = existing;
      pushHistory(rec, scene);
    } else {
      rec = { slug, history: [scene], cursor: 1 };
      db.episodes[slug] = rec;
    }
    rec.storyBrief = { ...film.storyBrief, episodeSlug: slug };
    rec.worldKit = film.worldKit;
    rec.filmIntent = film.intent;
    await saveDb(db);
    const wm = await alignSceneInBrowserAsync(slug, scene);
    return {
      ok: true,
      slug,
      intake: intakeReportOf(intakeOnly),
      intent: film.intent,
      ir: film.ir,
      report: film.report,
      warnings: film.report.warnings,
      scene,
      baseSha256: computeSceneSha256(scene),
      historyMeta: { cursor: rec.cursor, count: rec.history.length },
      wordMap: wm,
      lintSummary: computeStaticLintSummary(scene, wm),
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/pipeline/import-stage") {
    const slug = String(body.slug ?? "").trim();
    const rawText = String(body.rawText ?? "").trim();
    const rec = db.episodes[slug];
    if (!rec) throw new Error("Episode not found.");
    const classified = classifyUniversalAiReply(rawText);

    if (classified.kind === "story_brief") {
      const storyBrief = StoryBriefV1Schema.parse(classified.parsedJson);
      rec.storyBrief = storyBrief;
      await saveDb(db);
      return { ok: true, kind: "story_brief", summary: classified.summary, storyBrief } as unknown as T;
    }
    if (classified.kind === "world_kit") {
      const worldKit = WorldKitV1Schema.parse(classified.parsedJson);
      rec.worldKit = worldKit;
      const cur = SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1]);
      const nextDoc = SceneDocumentV1Schema.parse({
        ...cur,
        environment: {
          ...cur.environment,
          builder: worldKit.baseBuilder,
          lightMood: worldKit.lightMood,
          timeOfDay01: worldKit.timeOfDay01,
          weather: worldKit.weather,
          keyFillRatio: worldKit.keyFillRatio,
          worldKit,
        },
      });
      pushHistory(rec, nextDoc);
      await saveDb(db);
      const wm = await alignSceneInBrowserAsync(slug, nextDoc);
      return {
        ok: true,
        kind: "world_kit",
        summary: classified.summary,
        worldKit,
        scene: nextDoc,
        baseSha256: computeSceneSha256(nextDoc),
        historyMeta: { cursor: rec.cursor, count: rec.history.length },
        wordMap: wm,
        lintSummary: computeStaticLintSummary(nextDoc, wm),
      } as unknown as T;
    }
    if (classified.kind === "sculta_script" && classified.scultaScript) {
      // The same WASM compiler the films use, on this device.
      const compile = await browserScultaCompilerOrNull();
      if (!compile) throw new HttpErrorCtor(500, { ok: false, error: "The Sculta compiler did not load in this browser." });
      let glbBytes: Uint8Array;
      try {
        glbBytes = await compile(classified.scultaScript);
      } catch (err) {
        throw new HttpErrorCtor(400, { ok: false, error: `The Sculta script did not build: ${err instanceof Error ? err.message : String(err)}` });
      }
      const assetId = sanitizeLocalBankAssetId(String(body.assetId ?? `sculta-${Date.now().toString(36)}`));
      const titleEn = String(body.titleEn ?? assetId).trim() || assetId;
      const compiled = compileExternalGlbBytesToBankRecord({
        glbBytes,
        id: assetId,
        titleEn,
        titleId: titleEn,
        category: "artifact",
        tags: ["sculta-foundry"],
      });
      registerExternalGlbBytes(compiled.entry.catalogEntry.id, compiled.glbBytes);
      await putStaticBankRecord({ id: compiled.entry.catalogEntry.id, entry: compiled.entry, glbBase64: uint8ToBase64(compiled.glbBytes) });
      const updated = await loadStaticBankRecords();
      registerCustomCatalogProps(updated.map((r) => r.entry.catalogEntry));
      return {
        ok: true,
        kind: "sculta_script",
        summary: `Compiled the Sculta model "${titleEn}"`,
        entries: updated.map((r) => r.entry),
        assetId: compiled.entry.catalogEntry.id,
      } as unknown as T;
    }
    if (classified.kind === "foundry_asset" && classified.parsedJson) {
      const compiled = compileDeclarativeFoundryPayloadToBankRecords(classified.parsedJson);
      for (const item of compiled) {
        registerExternalGlbBytes(item.entry.catalogEntry.id, item.glbBytes);
        await putStaticBankRecord({
          id: item.entry.catalogEntry.id,
          entry: item.entry,
          glbBase64: uint8ToBase64(item.glbBytes),
          authoringSpec: item.authoringSpec,
        });
      }
      const updated = await loadStaticBankRecords();
      registerCustomCatalogProps(updated.map((r) => r.entry.catalogEntry));
      return {
        ok: true,
        kind: "foundry_asset",
        summary: `Compiled ${compiled.length} Foundry 3D asset(s)`,
        entries: updated.map((r) => r.entry),
        assetId: compiled[0]?.entry.catalogEntry.id,
      } as unknown as T;
    }
    if (classified.kind === "scene_document" && classified.parsedJson) {
      const nextDoc = SceneDocumentV1Schema.parse({
        ...(classified.parsedJson as Record<string, unknown>),
        episodeSlug: slug,
      });
      pushHistory(rec, nextDoc);
      await saveDb(db);
      const wm = await alignSceneInBrowserAsync(slug, nextDoc);
      return {
        ok: true,
        kind: "scene_document",
        summary: classified.summary,
        scene: nextDoc,
        baseSha256: computeSceneSha256(nextDoc),
        historyMeta: { cursor: rec.cursor, count: rec.history.length },
        wordMap: wm,
        lintSummary: computeStaticLintSummary(nextDoc, wm),
      } as unknown as T;
    }
    throw new HttpErrorCtor(400, { ok: false, error: `Unrecognized AI reply (${classified.summary}).` });
  }

  if (pathUrl === "/__studio/api/channel-brand") {
    const validated = ChannelBrandSchema.parse(body);
    db.channelBrand = validated;
    await saveDb(db);
    return { ok: true, channelBrand: validated } as unknown as T;
  }

  if (pathUrl === "/__studio/api/sand3d/resolve") {
    const usdaPath =
      typeof body.usdaPath === "string" && body.usdaPath.length > 0 ? body.usdaPath : undefined;
    if (body.allowRemote !== true && !usdaPath) {
      throw new HttpErrorCtor(404, {
        ok: false,
        error: "Static offline mode uses bundled cleanroom fallbackAssetId.",
      });
    }
    const query = String(body.query ?? "").trim();
    const dataset =
      typeof body.dataset === "string" && body.dataset.length > 0
        ? (body.dataset as Sand3dDatasetShortId)
        : undefined;
    const entryId =
      typeof body.entryId === "string" && body.entryId.length > 0 ? body.entryId : undefined;
    const compiled = await resolveAndCompileSand3dAsset({
      query,
      dataset,
      entryId,
      usdaPath,
    });
    if (!compiled) {
      throw new HttpErrorCtor(404, { ok: false, error: "No matching Sand3D asset found." });
    }
    return {
      ok: true,
      cached: false,
      runtimeAssetId: compiled.runtimeAssetId,
      glbBase64: uint8ToBase64(compiled.conversion.glbBytes),
      dimensions: compiled.conversion.dimensions,
      triangleCount: compiled.conversion.triangleCount,
      joints: compiled.conversion.joints,
      attribution: compiled.attribution,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/pin") {
    const rawUsdaText = typeof body.usdaText === "string" ? body.usdaText.trim() : "";
    const query = String(body.query ?? body.title ?? "").trim();
    const dataset =
      typeof body.dataset === "string" && body.dataset.length > 0
        ? (body.dataset as Sand3dDatasetShortId)
        : undefined;
    const entryId =
      typeof body.entryId === "string" && body.entryId.length > 0 ? body.entryId : undefined;
    const usdaPath =
      typeof body.usdaPath === "string" && body.usdaPath.length > 0 ? body.usdaPath : undefined;

    let pinned: ReturnType<typeof compileSand3dBundleToBankRecord> | null = null;
    if (rawUsdaText.startsWith("#usda")) {
      const title = query || "pinned_asset";
      const ds = dataset ?? "sand3d-objaverse";
      const eid = entryId ?? `local-${Date.now().toString(36)}`;
      const runtimeId = computeSand3dRuntimeAssetId({ query: title, dataset: ds, entryId: eid });
      const conversion = convertSand3dUsdaToGlb(rawUsdaText, { assetId: runtimeId });
      pinned = compileSand3dBundleToBankRecord(
        {
          runtimeAssetId: runtimeId,
          hit: {
            dataset: ds,
            entryId: eid,
            title,
            family: title,
            usdaPath: usdaPath ?? `${eid}.usda`,
            usdaBytes: rawUsdaText.length,
            nJoints: conversion.joints.length,
            nParts: Math.max(1, conversion.joints.length + 1),
            fScore: 0.9,
            relevanceScore: 200,
            license: "CC-BY-4.0",
            datasetUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
            usdaDownloadUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
          },
          conversion,
          attribution: {
            runtimeAssetId: runtimeId,
            dataset: ds,
            entryId: eid,
            title,
            license: "CC-BY-4.0",
            citation: `Sand3D (${ds}/${eid}, "${title}") — CC-BY-4.0`,
            sourceUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
          },
        },
        {
          customId: typeof body.customId === "string" ? body.customId : undefined,
          customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
          customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
        },
      );
    } else {
      pinned = await resolveAndPinSand3dToBankRecord({
        query,
        dataset,
        entryId,
        usdaPath,
        customId: typeof body.customId === "string" ? body.customId : undefined,
        customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
        customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
      });
    }

    if (!pinned) {
      throw new HttpErrorCtor(404, { ok: false, error: "Unable to pin Sand3D asset in static mode." });
    }

    const b64 = uint8ToBase64(pinned.glbBytes);
    await putStaticBankRecord({
      id: pinned.entry.catalogEntry.id,
      entry: pinned.entry,
      glbBase64: b64,
    });
    registerExternalGlbBytes(pinned.entry.catalogEntry.id, pinned.glbBytes);
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));

    return {
      ok: true,
      entry: pinned.entry,
      entries,
      glbBase64: b64,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/promote-part-joint") {
    const sourceAssetId = String(body.sourceAssetId ?? "").trim();
    const partName = String(body.partName ?? "").trim();
    const allRecsBefore = await loadStaticBankRecords();
    const recFound = allRecsBefore.find((r) => r.id === sourceAssetId);
    if (!recFound) await ensureCatalogGlbLibrary();
    const sourceGlbBytes = recFound
      ? base64ToUint8(recFound.glbBase64)
      : getRawGlbBytesForAssetSync(sourceAssetId);
    const sourceCatalogEntry = recFound?.entry.catalogEntry ?? findCatalogProp(sourceAssetId);
    if (!sourceGlbBytes || !sourceCatalogEntry) {
      throw new HttpErrorCtor(404, { ok: false, error: `Asset '${sourceAssetId}' not found.` });
    }
    const jointType = body.jointType === "prismatic" ? "prismatic" : "revolute";
    const rawAxis = Array.isArray(body.axis) ? body.axis : [0, 1, 0];
    const promoted = promoteAssetPartToJoint({
      sourceGlbBytes,
      sourceCatalogEntry,
      partName,
      jointId: typeof body.jointId === "string" ? body.jointId : undefined,
      jointType,
      axis: [Number(rawAxis[0] ?? 0), Number(rawAxis[1] ?? 1), Number(rawAxis[2] ?? 0)],
      min: typeof body.min === "number" ? body.min : jointType === "prismatic" ? 0 : -1.85,
      max: typeof body.max === "number" ? body.max : jointType === "prismatic" ? 0.32 : 1.85,
      initial: typeof body.initial === "number" ? body.initial : 0,
      customId: typeof body.customId === "string" ? body.customId : undefined,
      customTitleEn: typeof body.customTitleEn === "string" ? body.customTitleEn : undefined,
      customTitleId: typeof body.customTitleId === "string" ? body.customTitleId : undefined,
    });
    const b64 = uint8ToBase64(promoted.glbBytes);
    await putStaticBankRecord({
      id: promoted.entry.catalogEntry.id,
      entry: promoted.entry,
      glbBase64: b64,
    });
    registerExternalGlbBytes(promoted.entry.catalogEntry.id, promoted.glbBytes);
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    return {
      ok: true,
      jointId: promoted.jointId,
      entry: promoted.entry,
      entries,
      glbBase64: b64,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/foundry-build") {
    const compiled = compileDeclarativeFoundrySpecToBankRecord(body.spec ?? body);
    const b64 = uint8ToBase64(compiled.glbBytes);
    await putStaticBankRecord({
      id: compiled.entry.catalogEntry.id,
      entry: compiled.entry,
      glbBase64: b64,
      authoringSpec: compiled.authoringSpec,
    });
    registerExternalGlbBytes(compiled.entry.catalogEntry.id, compiled.glbBytes);
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    return {
      ok: true,
      entry: compiled.entry,
      entries,
      glbBase64: b64,
      validation: compiled.validation,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/auto-snap") {
    const id = String(body.id ?? "").trim();
    const recs = await loadStaticBankRecords();
    const found = recs.find((r) => r.id === id);
    if (!found?.authoringSpec) {
      throw new HttpErrorCtor(404, { ok: false, error: `No authoring JSON stored for '${id}'.` });
    }
    const strictBefore = compileAuthoringToStrictSpec(found.authoringSpec);
    const valBefore = validateStrictFoundrySpec(strictBefore);
    const snapped = autoSnapAuthoringToGround(found.authoringSpec, valBefore.restMinY);
    const compiled = compileDeclarativeFoundrySpecToBankRecord(snapped);
    const b64 = uint8ToBase64(compiled.glbBytes);
    await putStaticBankRecord({
      id: compiled.entry.catalogEntry.id,
      entry: compiled.entry,
      glbBase64: b64,
      authoringSpec: compiled.authoringSpec,
    });
    registerExternalGlbBytes(compiled.entry.catalogEntry.id, compiled.glbBytes);
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    return {
      ok: true,
      entry: compiled.entry,
      glbBase64: b64,
      authoringSpec: compiled.authoringSpec,
      validation: compiled.validation,
      entries,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/motion-bank/remove") {
    const id = String(body.id ?? "").trim();
    const next = (await loadStaticMotionLibraries()).filter((l) => l.id !== id);
    await saveStaticMotionLibraries(next);
    clearCustomMotionClips();
    registerCustomMotionLibraries(next);
    return { ok: true, customMotionLibraries: next } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/import") {
    const kind = String(body.kind ?? "foundry_json").trim();
    const compiledRecords: Array<{
      entry: LocalAssetBankEntry;
      glbBytes: Uint8Array;
      authoringSpec?: Record<string, unknown>;
      validation?: CompiledFoundryBankRecord["validation"];
    }> = [];
    let resultKind: "foundry_asset" | "foundry_patch" | "glb" | "usda" = "foundry_asset";

    try {
      if (
        kind === "foundry_json" ||
        kind === "auto_json" ||
        kind === "foundry_patch" ||
        kind === "motion_library"
      ) {
        const rawPayload =
          typeof body.jsonText === "string"
            ? extractJsonFromAiReply(body.jsonText)
            : (body.payload ?? body.specs ?? body.spec ?? body);
        const detected =
          kind === "motion_library"
            ? "motion_library"
            : kind === "foundry_patch"
              ? "foundry_patch"
              : classifyExternalAiJsonPayload(rawPayload);

        if (detected === "motion_library") {
          const libs = parseMotionLibraryPayload(rawPayload);
          const existing = await loadStaticMotionLibraries();
          const byId = new Map(existing.map((l) => [l.id, l]));
          for (const l of libs) {
            byId.set(l.id, l);
          }
          const mergedLibs = [...libs, ...existing.filter((e) => !libs.some((l) => l.id === e.id))];
          await saveStaticMotionLibraries(mergedLibs);
          clearCustomMotionClips();
          registerCustomMotionLibraries(mergedLibs);
          return {
            ok: true,
            resultKind: "motion_library",
            importedLibraries: libs,
            customMotionLibraries: mergedLibs,
          } as unknown as T;
        }

        if (detected === "foundry_patch") {
          resultKind = "foundry_patch";
          const patches = Array.isArray(rawPayload) ? rawPayload : [rawPayload];
          const recs = await loadStaticBankRecords();
          const specMap = new Map<string, Record<string, unknown>>();
          for (const r of recs) {
            if (r.authoringSpec) specMap.set(r.id, r.authoringSpec);
          }
          for (const patchObj of patches) {
            const targetRaw = String(
              (patchObj as { targetAssetId?: string }).targetAssetId ?? body.targetAssetId ?? "",
            );
            const sanitizedTarget = sanitizeLocalBankAssetId(targetRaw);
            const baseAuthoring =
              (body.baseAuthoringSpec as Record<string, unknown> | undefined) ??
              specMap.get(targetRaw) ??
              specMap.get(sanitizedTarget);
            if (!baseAuthoring) {
              throw new Error(
                `Target asset '${targetRaw}' does not have stored Authoring JSON yet.`,
              );
            }
            const patched = applyFoundryPatch(baseAuthoring, patchObj);
            const rec = compileDeclarativeFoundrySpecToBankRecord(patched);
            specMap.set(rec.entry.catalogEntry.id, rec.authoringSpec);
            compiledRecords.push(rec);
          }
        } else {
          compiledRecords.push(...compileDeclarativeFoundryPayloadToBankRecords(rawPayload));
        }
      } else if (kind === "glb") {
        resultKind = "glb";
        const glbBase64 = String(body.glbBase64 ?? "").trim();
        if (!glbBase64) {
          throw new Error("Missing glbBase64 payload.");
        }
        const glbBytes = base64ToUint8(glbBase64);
        if (glbBytes.byteLength === 0) {
          throw new Error("Empty GLB binary payload.");
        }
        compiledRecords.push(
          compileExternalGlbBytesToBankRecord({
            glbBytes,
            id: typeof body.customId === "string" ? body.customId : undefined,
            fileName: typeof body.fileName === "string" ? body.fileName : undefined,
            titleEn: typeof body.titleEn === "string" ? body.titleEn : undefined,
            titleId: typeof body.titleId === "string" ? body.titleId : undefined,
            category:
              body.category === "furniture" ||
              body.category === "vehicle" ||
              body.category === "nature" ||
              body.category === "artifact"
                ? body.category
                : undefined,
          }),
        );
      } else if (kind === "usda") {
        resultKind = "usda";
        const usdaText = String(body.usdaText ?? "").trim();
        if (!usdaText) {
          throw new Error("Missing usdaText payload.");
        }
        const title = String(body.title ?? "External OpenUSD Asset").trim() || "External OpenUSD Asset";
        const runtimeId = computeSand3dRuntimeAssetId({
          query: title,
          dataset: "sand3d-articraft",
          entryId: body.customId ? String(body.customId) : title,
        });
        const conversion = convertSand3dUsdaToGlb(usdaText, { assetId: runtimeId });
        compiledRecords.push(
          compileSand3dBundleToBankRecord(
            {
              runtimeAssetId: runtimeId,
              hit: {
                dataset: "sand3d-articraft",
                entryId: runtimeId,
                title,
                family: title,
                usdaPath: `${runtimeId}.usda`,
                usdaBytes: usdaText.length,
                nJoints: conversion.joints.length,
                nParts: Math.max(1, conversion.joints.length + 1),
                fScore: 0.92,
                relevanceScore: 220,
                license: "CC-BY-4.0",
                datasetUrl: "local://custom-usda",
                usdaDownloadUrl: "local://custom-usda",
              },
              conversion,
              attribution: {
                runtimeAssetId: runtimeId,
                dataset: "sand3d-articraft",
                entryId: runtimeId,
                title,
                license: "CC-BY-4.0",
                citation: `Custom OpenUSD ("${title}")`,
                sourceUrl: "local://custom-usda",
              },
            },
            {
              customId: typeof body.customId === "string" ? body.customId : undefined,
              customTitleEn: typeof body.titleEn === "string" ? body.titleEn : undefined,
              customTitleId: typeof body.titleId === "string" ? body.titleId : undefined,
            },
          ),
        );
      }
    } catch (err) {
      throw new HttpErrorCtor(400, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    const importedOut: Array<{
      entry: LocalAssetBankEntry;
      glbBase64: string;
      authoringSpec?: Record<string, unknown>;
      validation?: CompiledFoundryBankRecord["validation"];
    }> = [];
    for (const rec of compiledRecords) {
      const b64 = uint8ToBase64(rec.glbBytes);
      await putStaticBankRecord({
        id: rec.entry.catalogEntry.id,
        entry: rec.entry,
        glbBase64: b64,
        ...(rec.authoringSpec ? { authoringSpec: rec.authoringSpec } : {}),
      });
      registerExternalGlbBytes(rec.entry.catalogEntry.id, rec.glbBytes);
      importedOut.push({
        entry: rec.entry,
        glbBase64: b64,
        ...(rec.authoringSpec ? { authoringSpec: rec.authoringSpec } : {}),
        ...(rec.validation ? { validation: rec.validation } : {}),
      });
    }
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    return {
      ok: true,
      resultKind,
      imported: importedOut,
      entries,
    } as unknown as T;
  }

  if (pathUrl === "/__studio/api/asset-bank/remove") {
    const id = String(body.id ?? "").trim();
    await deleteStaticBankRecord(id);
    const allRecs = await loadStaticBankRecords();
    const entries = allRecs.map((r) => r.entry);
    clearCustomCatalogProps("local_bank");
    registerCustomCatalogProps(entries.map((e) => e.catalogEntry));
    return { ok: true, entries } as unknown as T;
  }

  if (pathUrl === "/__studio/api/selection" || pathUrl === "/__studio/api/active-context") {
    return { ok: true } as unknown as T;
  }

  throw new HttpErrorCtor(404, { error: `Unknown static endpoint: ${pathUrl}` });
}

/**
 * Export one film as a portable `.mehan` file (current scene + undo history, brief,
 * world kit, the custom assets it references and the custom motion libraries).
 */
export async function exportStaticProjectFile(slug: string, opts: { withVoices?: boolean } = {}): Promise<{ fileName: string; bytes: Uint8Array }> {
  const db = await loadDb();
  const rec = db.episodes[slug];
  if (!rec) throw new Error(`Film "${slug}" not found.`);
  const episode: MehanProjectEpisode = {
    slug,
    history: rec.history,
    cursor: rec.cursor,
    storyBrief: rec.storyBrief ?? undefined,
    worldKit: rec.worldKit ?? undefined,
    filmIntent: rec.filmIntent ?? undefined,
  };
  const bankRecs = await loadStaticBankRecords();
  const used = new Set(collectReferencedAssetIds(episode, bankRecs.map((r) => r.id)));
  const project: MehanProjectFileV1 = {
    format: MEHAN_PROJECT_FORMAT,
    version: MEHAN_PROJECT_VERSION,
    exportedAt: new Date().toISOString(),
    episode,
    assets: bankRecs.filter((r) => used.has(r.id)),
    motionLibraries: await loadStaticMotionLibraries(),
    ...(opts.withVoices ? { voices: exportBeatVoices(slug, SceneDocumentV1Schema.parse(rec.history[rec.cursor - 1])) } : {}),
  };
  return { fileName: `${slug}${MEHAN_PROJECT_EXTENSION}`, bytes: await encodeMehanProject(project) };
}

/**
 * A fingerprint of a film's content (its undo history and documents), independent of export
 * time: sync uses it to tell whether the film changed on this device since the last sync.
 */
export async function staticFilmFingerprint(slug: string): Promise<string | null> {
  const db = await loadDb();
  const rec = db.episodes[slug];
  if (!rec) return null;
  const text = JSON.stringify([rec.history, rec.cursor, rec.storyBrief ?? null, rec.worldKit ?? null, rec.filmIntent ?? null]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Import a `.mehan` file as a new film. Every document is re-validated against its schema;
 * a slug that already exists is renamed (`name-2`) unless `replaceSlug` names the film to update.
 */
export async function importStaticProjectFile(
  bytes: Uint8Array,
  options: {
    /**
     * Update this existing film in place (a synced film pulled again). Its undo history is
     * replaced by the incoming one. Without it, a clashing slug becomes `name-2`.
     */
    replaceSlug?: string;
  } = {},
): Promise<{ slug: string; importedAssets: number; skippedScenes: number }> {
  const project = await decodeMehanProject(bytes);
  let history: SceneDocumentV1[] = [];
  let skippedScenes = 0;
  let cursor = 0;
  project.episode.history.forEach((doc, i) => {
    const parsed = SceneDocumentV1Schema.safeParse(doc);
    if (!parsed.success) {
      skippedScenes += 1;
      return;
    }
    history.push(parsed.data);
    if (i < project.episode.cursor) cursor = history.length;
  });
  if (history.length === 0) {
    throw new MehanProjectFileError("The film inside this project file does not match the current scene format.");
  }
  if (cursor === 0) cursor = history.length;
  if (history.length > 20) {
    const dropped = history.length - 20;
    history = history.slice(dropped);
    cursor = Math.max(1, cursor - dropped);
  }
  const storyBrief = StoryBriefV1Schema.safeParse(project.episode.storyBrief);
  const worldKit = WorldKitV1Schema.safeParse(project.episode.worldKit);
  const filmIntent = parseStoredFilmIntent(project.episode.filmIntent);

  const existingAssets = new Set((await loadStaticBankRecords()).map((r) => r.id));
  let importedAssets = 0;
  for (const asset of project.assets) {
    if (existingAssets.has(asset.id)) continue;
    const entry = LocalAssetBankEntrySchema.safeParse(asset.entry);
    if (!entry.success) continue;
    await putStaticBankRecord({
      id: asset.id,
      entry: entry.data as LocalAssetBankEntry,
      glbBase64: asset.glbBase64,
      ...(asset.authoringSpec ? { authoringSpec: asset.authoringSpec } : {}),
    });
    importedAssets += 1;
  }

  const motionLibs = await loadStaticMotionLibraries();
  const knownMotion = new Set(motionLibs.map((l) => l.id));
  let motionChanged = false;
  for (const lib of project.motionLibraries) {
    const parsed = MotionLibraryV1Schema.safeParse(lib);
    if (parsed.success && !knownMotion.has(parsed.data.id)) {
      motionLibs.push(parsed.data);
      knownMotion.add(parsed.data.id);
      motionChanged = true;
    }
  }
  if (motionChanged) await saveStaticMotionLibraries(motionLibs);

  const db = await loadDb();
  const slug =
    options.replaceSlug && options.replaceSlug in db.episodes
      ? options.replaceSlug
      : uniqueSlug(project.episode.slug, (s) => s in db.episodes);
  db.episodes[slug] = {
    slug,
    history,
    cursor,
    storyBrief: storyBrief.success ? storyBrief.data : null,
    worldKit: worldKit.success ? worldKit.data : null,
    filmIntent,
  };
  await saveDb(db);
  return { slug, importedAssets, skippedScenes };
}
