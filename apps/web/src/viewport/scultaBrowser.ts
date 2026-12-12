import type { ScultaCompiler } from "@mehan-studio/pipeline/browser";

/**
 * The Sculta WASM engine in this browser, fetched on first use only (about 530 KB gz), so a film
 * without an AI-made model never downloads it. No network beyond the WASM file itself: the
 * engine has no imports, so a script can only make geometry.
 */
let compiler: Promise<ScultaCompiler> | null = null;

export function browserScultaCompiler(): Promise<ScultaCompiler> {
  compiler ??= (async () => {
    const [{ loadSculta }, { default: wasmUrl }, { scultaCompilerFor }] = await Promise.all([
      import("sculta-3d/edge"),
      import("sculta-3d/sculta.wasm?url"),
      import("@mehan-studio/pipeline/browser"),
    ]);
    return scultaCompilerFor(await loadSculta(wasmUrl));
  })();
  compiler.catch(() => {
    compiler = null;
  });
  return compiler;
}

/** The compiler, or null when this browser cannot run it (the film then says so). */
export async function browserScultaCompilerOrNull(): Promise<ScultaCompiler | null> {
  try {
    return await browserScultaCompiler();
  } catch {
    return null;
  }
}
