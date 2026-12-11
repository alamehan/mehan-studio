/**
 * The built-in catalog `.glb` library (base64 per asset id). Lookups are synchronous so
 * `renderAt` stays deterministic; how the library arrives depends on the entry point:
 * Node (CLI, gates, tests) installs it eagerly, the browser app loads it as its own chunk
 * while the UI boots and waits for it before loading a film (`ensureCatalogGlbLibrary`).
 */
let library: Readonly<Record<string, string>> = {};
let ready = false;
let pending: Promise<void> | null = null;

export function installCatalogGlbLibrary(map: Readonly<Record<string, string>>): void {
  library = map;
  ready = true;
}

export function catalogGlbLibrary(): Readonly<Record<string, string>> {
  return library;
}

export function isCatalogGlbLibraryReady(): boolean {
  return ready;
}

/** Loads the library once (a separate chunk in the browser build); resolves when it is installed. */
export function ensureCatalogGlbLibrary(): Promise<void> {
  if (ready) return Promise.resolve();
  pending ??= import("./generatedGlbBundle.js").then((m) => installCatalogGlbLibrary(m.GENERATED_CATALOG_GLB_BASE64));
  return pending;
}
