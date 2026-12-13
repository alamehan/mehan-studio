/**
 * Build before shooting: the world and its things are improved in rounds, each one a small,
 * focused prompt for any AI (BYOAI), until the film is "ready to shoot".
 *
 * - `assessReadiness` reads a built film: how each thing of the story is modelled (an exact item,
 *   the AI's own model, a look-alike, a stand-in, a model that did not build) and how full each
 *   area (location) is, against a target set by its scale.
 * - `buildRoundPrompt` is the next round's prompt: the film, the world, the beats and every thing
 *   with its status as context, then a task on the weakest parts only.
 * - `mergeRoundReply` folds the AI's reply into the stored intent (replace by id, add new things
 *   to an area) and validates it through the intake.
 */
import type { FilmIntentV3, SceneDocumentV1 } from "@mehan-studio/schema";
import { resolveIntentProp } from "../director/PropResolver.js";
import { defaultPromptCatalog } from "./FilmIntentPrompts.js";
import { intakeFilmIntent } from "./FilmIntentIntake.js";
import { parseStoredFilmIntent } from "./FilmIntentVersions.js";
import { scultaGuideLines } from "./ScultaGuide.js";

export type ThingStatus = "exact" | "model" | "look_alike" | "stand_in" | "failed";

export interface ThingReadiness {
  id: string;
  name: string;
  importance: string;
  location?: string;
  status: ThingStatus;
  /** The catalog or kit item it stands as (exact or look-alike). */
  assetId?: string;
}

export interface AreaReadiness {
  id: string;
  place: string;
  scale: string;
  things: number;
  target: number;
  filled: boolean;
}

export interface FilmReadiness {
  /** 0-100. */
  score: number;
  /** "Enough": every hero and support thing is right and every area is reasonably full. */
  ready: boolean;
  things: ThingReadiness[];
  areas: AreaReadiness[];
  /** What keeps the film from "enough", most important first (thing or area names). */
  blockers: string[];
  counts: Record<ThingStatus, number>;
}

/** Things an area of this scale wants on screen to not look empty. */
type Scale = FilmIntentV3["locations"][number]["scale"];
const AREA_TARGET: Record<Scale, number> = {
  macro: 4,
  tabletop: 5,
  room: 7,
  building: 8,
  street: 10,
  village: 12,
  valley: 10,
  landscape: 10,
  vast: 8,
  planet: 4,
};

/** The location of each act, in order (beats inherit the last named location). */
function actLocations(intent: FilmIntentV3): string[] {
  const out: string[] = [];
  let cur = intent.locations[0]?.id ?? "";
  for (const b of intent.beats) {
    if (b.location) cur = b.location;
    if (out[out.length - 1] !== cur) out.push(cur);
  }
  return out;
}

export function assessReadiness(input: { intent: FilmIntentV3; scene?: SceneDocumentV1 | null; standIns?: readonly string[] }): FilmReadiness {
  const { intent } = input;
  const failedNames = new Set((input.standIns ?? []).map((n) => n.toLowerCase()));
  const things: ThingReadiness[] = intent.props.map((p) => {
    const base = { id: p.id, name: p.name, importance: p.importance, ...(p.location ? { location: p.location } : {}) };
    if (p.sculpt && failedNames.has(p.name.toLowerCase())) return { ...base, status: "failed" as const };
    const r = resolveIntentProp(p.name, p.catalogId, p.sculpt ? { sculpt: p.sculpt } : {});
    if (r.layer === "sculta") return { ...base, status: "model" as const };
    const assetId = r.source.type === "catalog" ? r.source.assetId : undefined;
    if (r.layer === "stand_in" || r.layer === "sand3d" || failedNames.has(p.name.toLowerCase())) return { ...base, status: "stand_in" as const, ...(assetId ? { assetId } : {}) };
    return { ...base, status: r.score >= 90 ? ("exact" as const) : ("look_alike" as const), ...(assetId ? { assetId } : {}) };
  });

  // Things per area: what the built sets hold (the Director's set dressing included).
  const perArea = new Map<string, number>();
  const order = actLocations(intent);
  const acts = input.scene?.scenes ?? [];
  if (acts.length === order.length && acts.length > 0) {
    acts.forEach((a, i) => perArea.set(order[i]!, Math.max(perArea.get(order[i]!) ?? 0, a.props.length)));
  } else {
    for (const t of things) {
      const loc = t.location ?? intent.locations[0]?.id ?? "";
      perArea.set(loc, (perArea.get(loc) ?? 0) + 1);
    }
  }
  const areas: AreaReadiness[] = intent.locations.map((l) => {
    const target = AREA_TARGET[l.scale] ?? 8;
    const n = perArea.get(l.id) ?? 0;
    return { id: l.id, place: l.place, scale: l.scale, things: n, target, filled: n >= target };
  });

  const blockers: string[] = [];
  for (const t of things) {
    const bad = t.status === "failed" || t.status === "stand_in" || (t.importance === "hero" && t.status === "look_alike");
    if (bad && (t.importance === "hero" || t.importance === "support")) blockers.push(t.name);
  }
  for (const a of areas) if (a.things < Math.ceil(a.target * 0.6)) blockers.push(a.place);

  const worth: Record<ThingStatus, number> = { exact: 1, model: 1, look_alike: 0.5, stand_in: 0, failed: 0 };
  const weight = (t: ThingReadiness) => (t.importance === "hero" ? 3 : t.importance === "support" ? 2 : 1);
  const totalW = things.reduce((s, t) => s + weight(t), 0);
  const thingScore = totalW > 0 ? things.reduce((s, t) => s + weight(t) * worth[t.status], 0) / totalW : 0;
  const areaScore = areas.length > 0 ? areas.reduce((s, a) => s + Math.min(1, a.things / a.target), 0) / areas.length : 0;
  const score = Math.round(100 * (0.7 * thingScore + 0.3 * areaScore));
  const counts: Record<ThingStatus, number> = { exact: 0, model: 0, look_alike: 0, stand_in: 0, failed: 0 };
  for (const t of things) counts[t.status] += 1;
  return { score, ready: blockers.length === 0 && score >= 75, things, areas, blockers, counts };
}

const STATUS_TEXT: Record<ThingStatus, string> = {
  exact: "right (ready-made item)",
  model: "right (your own model)",
  look_alike: "LOOK-ALIKE: a ready-made item that is only similar",
  stand_in: "STAND-IN: a plain placeholder shape",
  failed: "MODEL DID NOT BUILD: rewrite it simpler, strictly by the rules",
};

/** Most things one reply may change: a round stays small so the AI can take care over each. */
export const ROUND_BATCH = 12;

export function buildRoundPrompt(input: { intent: FilmIntentV3; readiness: FilmReadiness; round: number; styleId?: string; focusAreaId?: string }): string {
  const { intent, readiness, round } = input;
  const nameLang = intent.lang === "id" ? "natural Indonesian" : "natural English";
  const focus = input.focusAreaId ? readiness.areas.find((a) => a.id === input.focusAreaId) : undefined;
  const room = 40 - intent.props.length;
  const beatsLines = (() => {
    let cur = intent.locations[0]?.id ?? "";
    return intent.beats.map((b) => {
      if (b.location) cur = b.location;
      return `- ${b.id} @${cur}: "${b.narration}" — ${b.visual}`;
    });
  })();
  const weakest = readiness.things.filter((t) => t.status !== "exact" && t.status !== "model");
  return [
    `# Mehan Studio — build round ${round}: the world and its things`,
    `You are the art director of a short 3D animated film. Before it is shot, its world is built in rounds; this is round ${round}. Improve only the weakest parts listed below, with real care, then return ONE \`\`\`json block and nothing else.`,
    ``,
    `## The film`,
    `- Title: ${intent.title}`,
    `- Logline: ${intent.logline}`,
    `- Language of names: ${nameLang} (keys and enum values stay English)`,
    ...(input.styleId ? [`- Look: ${input.styleId}`] : []),
    ``,
    `## The world (one world, these areas)`,
    ...intent.locations.map((l) => {
      const a = readiness.areas.find((x) => x.id === l.id);
      return `- ${l.id}: ${l.place} (${l.setting}, ${l.scale}, ${l.timeOfDay}, ${l.weather}, ${l.mood}${l.era ? `, ${l.era}` : ""}${l.palette ? `, palette ${l.palette}` : ""}) — ${a?.things ?? 0} things on set, wants at least ${a?.target ?? 8}`;
    }),
    ``,
    `## What each area must show (the story)`,
    ...beatsLines,
    ``,
    `## The things now (${intent.props.length} of at most 40)`,
    ...readiness.things.map((t) => `- ${t.id}: ${t.name} [${t.importance}${t.location ? `, area ${t.location}` : ""}] — ${STATUS_TEXT[t.status]}${t.assetId && t.status !== "exact" ? ` (${t.assetId})` : ""}`),
    ``,
    `## Task for this round (in this order, at most ${ROUND_BATCH} items in the reply)`,
    focus
      ? `1. Fill the area "${focus.id}" (${focus.place}): add the things that place really has, story first, then the ones that make it feel lived in (era and mood right).`
      : `1. Every thing marked MODEL DID NOT BUILD, STAND-IN or LOOK-ALIKE${weakest.length ? ` (${weakest.map((t) => t.id).join(", ")})` : ""}: give it its own "sculpt" (keep its "id"), or a "catalogId" only when a ready-made item IS that thing.`,
    focus ? `2. Keep each new thing in that area ("location": "${focus.id}").` : `2. Then fill the emptiest areas: add "dressing" things that the place really has, each with "location" set to its area id, so no area looks empty.`,
    `3. Hero things are on screen the longest: their models get the most parts and care (a recognisable silhouette, real colours, real size).`,
    `- Replace a thing by repeating its "id"; add a thing with a new kebab-case "id". Room left for new things: ${Math.max(0, room)}.`,
    `- No people or animals as things (the cast and crowds are separate).`,
    ``,
    `## Reply shape`,
    "```json",
    `{ "props": [ { "id": "kebab-id", "name": "...", "importance": "hero | support | dressing", "location": "<area id>", "catalogId": "only when a ready-made item IS the thing", "sculpt": "Sculta-Pipe script" } ] }`,
    "```",
    ``,
    `## Ready-made items (ids for "catalogId")`,
    defaultPromptCatalog(),
    ``,
    `## Writing "sculpt"`,
    ...scultaGuideLines(),
  ].join("\n");
}

export interface RoundMerge {
  ok: boolean;
  intent?: FilmIntentV3;
  updated: string[];
  added: string[];
  problems: string[];
}

function jsonOf(reply: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply);
  const text = (fenced ? fenced[1]! : reply).trim();
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
}

const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function mergeRoundReply(intent: FilmIntentV3, reply: string | unknown): RoundMerge {
  const parsed = typeof reply === "string" ? jsonOf(reply) : reply;
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && Array.isArray((parsed as { props?: unknown }).props) ? (parsed as { props: unknown[] }).props : null;
  if (!list) return { ok: false, updated: [], added: [], problems: ["The reply has no \"props\" list. Ask the AI again with the same prompt."] };
  const props = intent.props.map((p) => ({ ...p })) as Array<Record<string, unknown>>;
  const updated: string[] = [];
  const added: string[] = [];
  const problems: string[] = [];
  for (const raw of list.slice(0, ROUND_BATCH * 2)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    const name = typeof item.name === "string" ? item.name : "";
    const at = props.findIndex((p) => (id && p.id === id) || (name && normKey(String(p.name)) === normKey(name)));
    if (at >= 0) {
      const next = { ...props[at]!, ...Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined && v !== null && v !== "")) };
      // A new model replaces an earlier ready-made pick unless the reply names one again.
      if (item.sculpt && !item.catalogId) delete next.catalogId;
      next.id = props[at]!.id;
      props[at] = next;
      updated.push(String(next.name));
    } else if (props.length < 40) {
      props.push({ importance: "dressing", ...item });
      added.push(name || id || `thing ${props.length}`);
    } else {
      problems.push(`"${name || id}" was not added: a film holds at most 40 things.`);
    }
  }
  const intake = intakeFilmIntent({ ...intent, props }, { lang: intent.lang });
  if (!intake.ok || !intake.intent) return { ok: false, updated, added, problems: [...problems, ...(intake.errors ?? [])] };
  return { ok: true, intent: intake.intent, updated, added, problems };
}

/** A film's stored intent (any version) as a v3 intent, or null. */
export function storedIntentOf(raw: unknown): FilmIntentV3 | null {
  return parseStoredFilmIntent(raw);
}
