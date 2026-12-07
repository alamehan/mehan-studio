import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const pkgRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: pkgRoot,
  plugins: [react()],
  resolve: {
    conditions: ["onnxruntime-web-use-extern-wasm", "module", "browser", "development|production"],
  },
  build: {
    outDir: path.join(pkgRoot, "dist", "client"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
