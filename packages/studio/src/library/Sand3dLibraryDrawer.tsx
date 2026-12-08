import { matchUniversalCatalogArchetype } from "@mehan-studio/assets-core";
import type { Sand3dSearchHit } from "@mehan-studio/pipeline/browser";
import { resolveActiveSceneActAtTime, type ScenePatchOperation } from "@mehan-studio/schema";
import { Button, Drawer, EmptyState, PropertyRow, Select, Switch, TextField } from "@mehan-studio/ui";
import { BookmarkPlus, Box, Check, Plus, RefreshCw, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { isStaticWebStudioMode, studioGetJson } from "../security/studioRpcClient.js";
import { useStudioStore } from "../store/studioStore.js";
import { hydrateSingleSand3dSource } from "../viewport/sand3dClientHydrator.js";

const QUICK_SEARCH_CHIPS = [
  "chair",
  "lamp",
  "bicycle",
  "camera",
  "piano",
  "telescope",
  "tree",
  "teapot",
] as const;

export function Sand3dLibraryDrawer() {
  const open = useStudioStore((s) => s.sand3dOpen);
  const targetPropId = useStudioStore((s) => s.sand3dTargetPropId);
  const closeSand3dLibrary = useStudioStore((s) => s.closeSand3dLibrary);
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const patchScene = useStudioStore((s) => s.patchScene);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const showToast = useStudioStore((s) => s.showToast);
  const bumpSand3dHydrationTick = useStudioStore((s) => s.bumpSand3dHydrationTick);
  const pinSand3dToLocalBank = useStudioStore((s) => s.pinSand3dToLocalBank);

  const [query, setQuery] = useState("lamp");
  const [dataset, setDataset] = useState("all");
  const [articulatedOnly, setArticulatedOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<Sand3dSearchHit[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [failedThumbKeys, setFailedThumbKeys] = useState<Record<string, boolean>>({});

  const isId = locale === "id";

  const runSearch = async (q: string, ds: string, artic: boolean) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearching(true);
    try {
      const qs = new URLSearchParams({
        q: trimmed,
        ...(ds !== "all" ? { dataset: ds } : {}),
        ...(artic ? { articulated: "1" } : {}),
      });
      const res = await studioGetJson<{ ok: boolean; hits: Sand3dSearchHit[] }>(
        `/__studio/api/sand3d/search?${qs.toString()}`,
      );
      const filtered = artic ? (res.hits ?? []).filter((h) => h.nJoints > 0) : (res.hits ?? []);
      setHits(filtered);
      setSearchedOnce(true);
    } catch {
      setHits([]);
      setSearchedOnce(true);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (!searchedOnce) {
      void runSearch(query, dataset, articulatedOnly);
    }
  }, [open]);

  const handleImportHit = async (hit: Sand3dSearchHit) => {
    if (!scene) return;
    const hitKey = `${hit.dataset}:${hit.entryId}`;
    setImportingKey(hitKey);
    try {
      const hydrated = await hydrateSingleSand3dSource({
        query: hit.title,
        dataset: hit.dataset,
        entryId: hit.entryId,
        usdaPath: hit.usdaPath,
      });

      const fallback = matchUniversalCatalogArchetype(hit.title);
      const newSource = {
        type: "sand3d" as const,
        query: hit.title,
        dataset: hit.dataset,
        entryId: hit.entryId,
        fallbackAssetId: fallback.id,
      };

      const ops: ScenePatchOperation[] = [];
      const isMultiScene = scene.scenes.length > 0;
      const activeActIndex =
        isMultiScene && wordMap
          ? resolveActiveSceneActAtTime(scene, wordMap, playheadSec).activeAct.index
          : 0;
      const activePropsList = isMultiScene
        ? (scene.scenes[activeActIndex]?.props ?? [])
        : scene.props;
      const propsPathPrefix = isMultiScene ? `scenes.${activeActIndex}.props` : "props";

      const replaceIdx = targetPropId
        ? activePropsList.findIndex((p) => p.id === targetPropId)
        : -1;

      let focusPropId = targetPropId;
      if (replaceIdx >= 0) {
        ops.push({
          path: `${propsPathPrefix}.${replaceIdx}.source`,
          value: newSource,
        });
      } else {
        const cleanSlug =
          hit.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 16) || "object";
        const newId = `${cleanSlug}-${activePropsList.length + 1}`;
        focusPropId = newId;
        const spreadX = ((activePropsList.length % 3) - 1) * 0.85;
        ops.push({
          path: propsPathPrefix,
          value: [
            ...activePropsList,
            {
              id: newId,
              source: newSource,
              placement: {
                mode: "ground" as const,
                x: Number(spreadX.toFixed(2)),
                z: -1.25,
                yawDeg: -14,
              },
              scale: 1,
              explode01: 0,
            },
          ],
        });
      }

      if (hydrated?.attribution) {
        const alreadyCited = scene.sources.some(
          (s) => s.title.includes(hit.entryId) || s.claim.includes(hit.entryId),
        );
        if (!alreadyCited) {
          ops.push({
            path: "sources",
            value: [
              ...scene.sources,
              {
                claim: `3D model "${hit.title}" (${hit.dataset}/${hit.entryId})`,
                title: hydrated.attribution.citation,
                urlOrCitation: hydrated.attribution.sourceUrl,
              },
            ],
          });
        }
      }

      const ok = await patchScene(ops);
      bumpSand3dHydrationTick();
      if (ok && focusPropId) {
        await selectEntity(focusPropId);
        showToast(
          isId
            ? `Aset 3D "${hit.title}" (CC-BY-4.0) siap di panggung.`
            : `3D asset "${hit.title}" (CC-BY-4.0) staged cleanly.`,
        );
        closeSand3dLibrary();
      }
    } finally {
      setImportingKey(null);
    }
  };

  return (
    <Drawer
      open={open}
      title={isId ? "Pustaka 100K Aset 3D Open-Source (Sand3D)" : "100K Open-Source 3D Library (Sand3D)"}
      closeLabel={isId ? "Tutup" : "Close"}
      onClose={closeSand3dLibrary}
      testId="sand3d-library-drawer"
    >
      <div className="ms-tray-group">
        <p className="ms-help" style={{ margin: 0 }}>
          {isId
            ? "Cari langsung dari 100.000+ objek 3D Sandflow/sand3d (CC-BY-4.0). Otomatis dikonversi dari USDA ke GLB berartikulasi tanpa bangun dari nol."
            : "Search 100,000+ Sandflow/sand3d 3D models (CC-BY-4.0). Compiled directly from USDA into articulated GLB in <15ms with zero manual modeling."}
        </p>

        {targetPropId ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="ms-badge is-primary ms-mono">
              {isId ? `Mengganti prop: ${targetPropId}` : `Replacing prop: ${targetPropId}`}
            </span>
          </div>
        ) : null}

        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            void runSearch(query, dataset, articulatedOnly);
          }}
          style={{ display: "flex", gap: 6, alignItems: "flex-end" }}
        >
          <div style={{ flex: "1 1 0", minWidth: 0 }}>
            <TextField
              label={isId ? "Kata Kunci Objek 3D (Bahasa Inggris)" : "3D Object Search"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. lamp, chair, bicycle, piano, microscope..."
              testId="sand3d-search-input"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={searching || !query.trim()}
            data-testid="sand3d-search-btn"
          >
            {searching ? <RefreshCw size={14} /> : <Search size={14} />}
            <span>{isId ? "Cari" : "Search"}</span>
          </Button>
        </form>

        <div className="ms-quick-chips">
          {QUICK_SEARCH_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className={`ms-chip ${query.trim().toLowerCase() === chip ? "is-active" : ""}`}
              onClick={() => {
                setQuery(chip);
                void runSearch(chip, dataset, articulatedOnly);
              }}
              data-testid={`sand3d-chip-${chip}`}
            >
              {chip}
            </button>
          ))}
        </div>

        <PropertyRow label={isId ? "Koleksi" : "Dataset"}>
          <Select
            compact
            ariaLabel="Sand3D Dataset"
            value={dataset}
            onChange={(nextDs) => {
              setDataset(nextDs);
              void runSearch(query, nextDs, articulatedOnly);
            }}
            options={[
              { value: "all", label: isId ? "Semua Koleksi (100K+)" : "All Collections (100K+)" },
              { value: "sand3d-articraft", label: "Articraft (9.2K Articulated)" },
              { value: "sand3d-objaverse", label: "Objaverse (66.8K Props)" },
              { value: "sand3d-nature", label: "Nature (10K Flora & Rocks)" },
              { value: "sand3d-simready", label: "SimReady (Physics Props)" },
              { value: "sand3d-cad", label: "CAD (Mechanical)" },
            ]}
            testId="sand3d-dataset-select"
          />
        </PropertyRow>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="ms-label">
            {isId ? "Hanya objek bersendi gerak" : "Articulated joints only"}
          </span>
          <Switch
            checked={articulatedOnly}
            ariaLabel="Articulated joints only"
            onChange={(next) => {
              setArticulatedOnly(next);
              void runSearch(query, dataset, next);
            }}
            testId="sand3d-articulated-switch"
          />
        </div>
      </div>

      {hits.length === 0 && searchedOnce && !searching ? (
        <EmptyState
          title={isId ? "Belum ada hasil yang cocok" : "No matching 3D assets"}
          description={
            isId
              ? "Coba kata benda bahasa Inggris tunggal (mis. chair, lamp, camera, tree) atau periksa koneksi internet."
              : "Try a single English physical noun (e.g. chair, lamp, camera, tree) or check network connectivity."
          }
        />
      ) : (
        <div
          style={{ display: "flex", flexDirection: "column", gap: 6 }}
          data-testid="sand3d-results-list"
        >
          {hits.map((hit) => {
            const hitKey = `${hit.dataset}:${hit.entryId}`;
            const busy = importingKey === hitKey;
            const sizeKb = Math.max(1, Math.round(hit.usdaBytes / 1024));
            return (
              <div
                key={hitKey}
                className="ms-tray-group"
                style={{ gap: 6 }}
                data-testid={`sand3d-hit-${hit.entryId}`}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {hit.thumbnailUrl && !failedThumbKeys[hitKey] ? (
                      <img
                        src={
                          isStaticWebStudioMode
                            ? hit.thumbnailUrl
                            : `/__studio/api/sand3d/thumb?url=${encodeURIComponent(hit.thumbnailUrl)}`
                        }
                        alt=""
                        width={40}
                        height={40}
                        loading="lazy"
                        onError={() =>
                          setFailedThumbKeys((prev) => ({ ...prev, [hitKey]: true }))
                        }
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 8,
                          objectFit: "cover",
                          background: "var(--mds-paper)",
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <Box size={14} style={{ flexShrink: 0 }} />
                    )}
                    <strong
                      style={{
                        fontSize: 13,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {hit.title}
                    </strong>
                  </div>
                  <span className="ms-badge is-success ms-mono" style={{ flexShrink: 0 }}>
                    <Check size={10} />
                    <span>CC-BY-4.0</span>
                  </span>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                  <span className="ms-badge ms-mono">{hit.dataset.replace("sand3d-", "")}</span>
                  <span className="ms-badge ms-mono">{hit.nParts} parts</span>
                  {hit.nJoints > 0 ? (
                    <span className="ms-badge is-primary ms-mono">
                      <Sparkles size={10} />
                      <span>{hit.nJoints} joints</span>
                    </span>
                  ) : null}
                  <span className="ms-mono ms-help" style={{ marginLeft: "auto" }}>
                    {sizeKb} KB
                  </span>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy || !scene}
                    onClick={() => void handleImportHit(hit)}
                    data-testid={`sand3d-import-btn-${hit.entryId}`}
                  >
                    <Plus size={13} />
                    <span>
                      {busy
                        ? isId
                          ? "Mengonversi USDA -> GLB..."
                          : "Compiling USDA -> GLB..."
                        : targetPropId
                          ? isId
                            ? "Ganti ke Objek Ini"
                            : "Replace Selected Prop"
                          : isId
                            ? "Taruh ke Panggung"
                            : "Add to Stage"}
                    </span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      setImportingKey(hitKey);
                      try {
                        await pinSand3dToLocalBank({
                          query: hit.title,
                          dataset: hit.dataset,
                          entryId: hit.entryId,
                          usdaPath: hit.usdaPath,
                        });
                      } finally {
                        setImportingKey(null);
                      }
                    }}
                    data-testid={`sand3d-pin-bank-btn-${hit.entryId}`}
                  >
                    <BookmarkPlus size={13} />
                    <span>{isId ? "Simpan Lokal" : "Save Local"}</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
