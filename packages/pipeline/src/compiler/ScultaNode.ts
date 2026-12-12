import { type ScultaCompiler, scultaCompilerFor } from "./ScultaPrepare.js";

let compiler: Promise<ScultaCompiler> | null = null;

/** The Sculta compiler on this PC (the CLI, the local node and tests): WASM read from the package. */
export function loadScultaCompilerNode(): Promise<ScultaCompiler> {
  compiler ??= import("sculta-3d").then(async ({ loadSculta }) => scultaCompilerFor(await loadSculta()));
  compiler.catch(() => {
    compiler = null;
  });
  return compiler;
}
