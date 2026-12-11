// Node entry: the catalog library is installed synchronously at import (no chunk to wait for).
import { installCatalogGlbLibrary } from "./catalogGlbLibrary.js";
import { GENERATED_CATALOG_GLB_BASE64 } from "./generatedGlbBundle.js";

installCatalogGlbLibrary(GENERATED_CATALOG_GLB_BASE64);
