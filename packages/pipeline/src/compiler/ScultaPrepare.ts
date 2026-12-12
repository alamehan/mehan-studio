import { hasRegisteredGlbAsset, registerExternalGlbBytes, resolveScultaRuntimeAssetId } from "@mehan-studio/engine";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { buildFilm, type FilmRefusal, type FilmRequest, type FilmResult } from "./FilmService.js";

/**
 * Sculta, asset layer "sculta": an object the library, the catalog and the Noun Kit do not know is
 * modelled by the film's AI as a short Sculta-Pipe script and compiled on this device by the
 * Sculta WASM engine (no network, no GPU). The engine itself is loaded by the caller (the browser
 * fetches the WASM on first use; Node reads it from the package), so this module stays light.
 */

/** Compiles one script to GLB bytes; throws with Sculta's own message when it does not compile. */
export type ScultaCompiler = (script: string) => Promise<Uint8Array>;

/** The part of a loaded `sculta-3d` engine this module uses. */
export interface ScultaEngineLike {
  createSession(): {
    eval(code: string, opts?: { strict?: boolean }): { ok?: boolean; text?: string; error?: string };
    exportSceneBytes(format?: string): Uint8Array;
    free(): void;
  };
}

/** Largest triangle budget a sculpt may reach (the Noun Kit's own limit is 14,000). */
const MAX_GLB_BYTES = 4 * 1024 * 1024;

/** A compiler over a loaded engine: strict watertight check, every named part in one GLB. */
export function scultaCompilerFor(engine: ScultaEngineLike): ScultaCompiler {
  return async (script: string) => {
    const session = engine.createSession();
    try {
      const obs = session.eval(script, { strict: true });
      if (obs.ok === false) throw new Error(firstLine(obs.error ?? obs.text ?? "The script did not compile."));
      const glb = session.exportSceneBytes("glb");
      if (glb.byteLength === 0) throw new Error("The script made no part.");
      if (glb.byteLength > MAX_GLB_BYTES) throw new Error("The model is too heavy for a prop.");
      return glb;
    } finally {
      session.free();
    }
  };
}

function firstLine(text: string): string {
  return text.split("\n").find((l) => l.trim())?.trim().slice(0, 240) ?? "The script did not compile.";
}

export interface ScultaFailure {
  name: string;
  error: string;
}

export interface ScultaHydration {
  /** Models registered now (already-registered ones are not counted). */
  compiled: number;
  failures: ScultaFailure[];
}

/** Every prop of a scene: the film's own and each act's. */
export function scenePropSpecs(scene: Pick<SceneDocumentV1, "props" | "scenes">): SceneDocumentV1["props"] {
  return [...(scene.props ?? []), ...(scene.scenes ?? []).flatMap((a) => a.props ?? [])];
}

const failedScripts = new Map<string, string>();
const inflight = new Map<string, Promise<void>>();

/** Compile and register every Sculta model a scene uses. A failed script is not retried. */
export async function hydrateScultaProps(scene: Pick<SceneDocumentV1, "props" | "scenes">, compile: ScultaCompiler): Promise<ScultaHydration> {
  const sources = new Map<string, { name: string; script: string }>();
  const props = scenePropSpecs(scene);
  for (const p of props) {
    if (p.source.type !== "sculta") continue;
    sources.set(resolveScultaRuntimeAssetId(p.source), { name: p.source.name, script: p.source.script });
  }
  let compiled = 0;
  const failures: ScultaFailure[] = [];
  for (const [id, src] of sources) {
    if (hasRegisteredGlbAsset(id)) continue;
    const known = failedScripts.get(id);
    if (known) {
      failures.push({ name: src.name, error: known });
      continue;
    }
    let task = inflight.get(id);
    if (!task) {
      task = compile(src.script).then((bytes) => {
        registerExternalGlbBytes(id, bytes);
      });
      inflight.set(id, task);
      task.finally(() => inflight.delete(id)).catch(() => {});
    }
    try {
      await task;
      compiled += 1;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      failedScripts.set(id, error);
      failures.push({ name: src.name, error });
    }
  }
  return { compiled, failures };
}

/**
 * `buildFilm` with the AI's Sculta models: the film is directed, its sculpts are compiled and
 * registered, and the film is directed again so every shot is framed on the real model at its
 * real size. A sculpt that does not compile is dropped from the intent (the thing falls to the
 * next layer) and the film's warnings and stand-ins say so.
 */
export async function buildFilmWithSculpts(
  req: FilmRequest,
  getCompiler: () => Promise<ScultaCompiler | null>,
): Promise<FilmResult | FilmRefusal> {
  const first = buildFilm(req);
  if (!first.ok || !scenePropSpecs(first.film.scene).some((p) => p.source.type === "sculta")) return first;
  // Loaded only now: a film without an AI-made model never fetches the engine.
  const compile = await getCompiler();
  if (!compile) {
    first.film.report.warnings.push("The AI's own models (Sculta) could not be built here; stand-ins show instead.");
    return first;
  }
  const { compiled, failures } = await hydrateScultaProps(first.film.scene, compile);
  if (compiled === 0 && failures.length === 0) return first;
  const failedNames = new Set(failures.map((f) => f.name));
  const intent = {
    ...first.film.intent,
    props: first.film.intent.props.map((p) => {
      if (!p.sculpt || !failedNames.has(p.name)) return p;
      const { sculpt: _dropped, ...rest } = p;
      return rest;
    }),
  };
  const retry: FilmRequest =
    first.source === "intent" ? { ...req, intent } : first.source === "stored_intent" ? { ...req, storedIntent: intent } : req;
  const second = buildFilm(retry);
  if (!second.ok) return first;
  for (const f of failures) {
    second.film.report.warnings.push(`"${f.name}": the AI's model did not build (${f.error}); the next match stands in.`);
    if (!second.film.report.standIns.includes(f.name)) second.film.report.standIns.push(f.name);
  }
  // The stored intent keeps the scripts that failed, so a fixed script can replace them later.
  second.film.intent = { ...second.film.intent, props: first.film.intent.props };
  return second;
}
