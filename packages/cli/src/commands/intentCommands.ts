import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  buildExpressIntentPrompt,
  buildStepIntentPrompt,
  buildFilmWithSculpts,
  type IntentIntakeResult,
  type IntentStepId,
  intakeFilmIntent,
  INTENT_STEPS,
  loadScultaCompilerNode,
  loadWorkspaceAssetBankSync,
} from "@mehan-studio/pipeline";
import type { FilmIntentV3 } from "@mehan-studio/schema";
import { loadEpisodeScene, resolveEpisodeDir, saveEpisodeSceneWithHistory } from "../workspace/episodeFs.js";

/**
 * Agent path for the Film Intent contract: an agent (or a person in a terminal) asks for the
 * prompt, answers it, and applies the answer. Same prompts and intake as BYOAI and API keys.
 */

export interface IntentPromptCommandOptions {
  idea: string;
  lang?: "en" | "id";
  aspect?: FilmIntentV3["aspect"];
  duration?: FilmIntentV3["duration"];
  step?: IntentStepId;
}

export function runIntentPromptCommand(opts: IntentPromptCommandOptions): string {
  const base = {
    idea: opts.idea,
    lang: opts.lang ?? "en",
    aspect: opts.aspect ?? "16:9",
    duration: opts.duration ?? "standard",
  } as const;
  if (opts.step) {
    if (!INTENT_STEPS.includes(opts.step)) throw new Error(`Unknown step "${opts.step}". Use one of: ${INTENT_STEPS.join(", ")}.`);
    return buildStepIntentPrompt(opts.step, base);
  }
  return buildExpressIntentPrompt(base);
}

export interface IntentApplyCommandOptions {
  workspaceDir: string;
  /** Text of the AI reply (any shape the intake accepts). */
  reply: string;
  /** Existing film to rebuild; omitted → a new film named after the intent title. */
  slug?: string;
  idea?: string;
  lang?: "en" | "id";
  aspect?: FilmIntentV3["aspect"];
  duration?: FilmIntentV3["duration"];
}

export interface IntentApplyCommandResult {
  ok: boolean;
  slug?: string;
  beats?: number;
  look?: { builder: string; lightMood: string; weather: string };
  warnings?: string[];
  /** Things shown by a stand-in, always reported. */
  standIns?: string[];
  /** Hash of the compiled Film IR (what a pre-production lock stores). */
  irHash?: string;
  intake: Pick<IntentIntakeResult, "source" | "fixes" | "ambiguities" | "errors" | "needsRepair" | "repairPrompt">;
}

function titleSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "film"
  );
}

export async function runIntentApplyCommand(opts: IntentApplyCommandOptions): Promise<IntentApplyCommandResult> {
  const intake = intakeFilmIntent(opts.reply, {
    ...(opts.lang ? { lang: opts.lang } : {}),
    ...(opts.aspect ? { aspect: opts.aspect } : {}),
    ...(opts.duration ? { duration: opts.duration } : {}),
    ...(opts.idea ? { idea: opts.idea } : {}),
  });
  const report = {
    source: intake.source,
    fixes: intake.fixes,
    ambiguities: intake.ambiguities,
    errors: intake.errors,
    needsRepair: intake.needsRepair,
    repairPrompt: intake.repairPrompt,
  };
  if (!intake.ok || !intake.intent) return { ok: false, intake: report };

  let slug = opts.slug;
  let epDir = slug ? resolveEpisodeDir(opts.workspaceDir, slug) : "";
  const replacing = Boolean(slug && existsSync(path.join(epDir, "scene.json")));
  if (!slug) {
    const base = titleSlug(intake.intent.title);
    slug = base;
    for (let n = 2; existsSync(resolveEpisodeDir(opts.workspaceDir, slug)); n += 1) slug = `${base}-${n}`;
    epDir = resolveEpisodeDir(opts.workspaceDir, slug);
  }
  mkdirSync(epDir, { recursive: true });

  const bank = loadWorkspaceAssetBankSync(opts.workspaceDir);
  // The same build as the apps: the AI's own models (Sculta) are compiled and the film is
  // framed on them; a script that does not compile is reported and its stand-in stays.
  const built = await buildFilmWithSculpts(
    {
      slug,
      intent: intake.intent,
      extraLocalCatalogProps: bank.manifest.entries.map((e) => e.catalogEntry),
      ...(replacing ? { baseScene: loadEpisodeScene(epDir) } : {}),
    },
    () => loadScultaCompilerNode().catch(() => null),
  );
  if (!built.ok) return { ok: false, intake: report };
  const film = built.film;
  const write = (name: string, value: unknown) => writeFileSync(path.join(epDir, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  write("00-film-intent.json", film.intent);
  write("00-film-ir.json", film.ir);
  write("01-story-brief.json", { ...film.storyBrief, episodeSlug: slug });
  write("02-world-kit.json", film.worldKit);
  saveEpisodeSceneWithHistory(epDir, { ...film.scene, episodeSlug: slug });
  return {
    ok: true,
    slug,
    beats: film.scene.beats.length,
    look: {
      builder: film.scene.environment.builder,
      lightMood: film.scene.environment.lightMood,
      weather: film.scene.environment.weather ?? "none",
    },
    warnings: film.warnings,
    standIns: film.report.standIns,
    irHash: film.ir.hash,
    intake: report,
  };
}

/** Read the reply from a file path, or stdin when the path is "-". */
export function readReplySource(source: string): string {
  return readFileSync(source === "-" ? 0 : source, "utf8");
}
