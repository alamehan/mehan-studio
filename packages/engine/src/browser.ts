// Browser entry of @mehan-studio/engine: the full API; the 7 MB catalog library streams in as a
// separate chunk from boot, and the app awaits `ensureCatalogGlbLibrary()` before loading a film.
import { ensureCatalogGlbLibrary } from "./world/catalogGlbLibrary.js";

export * from "./api.js";

void ensureCatalogGlbLibrary();
