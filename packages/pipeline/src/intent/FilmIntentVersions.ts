import {
  FILM_INTENT_V3_SCHEMA_ID,
  type FilmIntentV2,
  FilmIntentV2Schema,
  type FilmIntentV3,
  FilmIntentV3Schema,
  type IntentLocation,
  type IntentWorld,
} from "@mehan-studio/schema";

/**
 * Film Intent versions. v3 is the contract; a v2 intent (one world, free-text beat locations) is
 * migrated losslessly: its world becomes the first location and every distinct beat location a
 * further location on the same world. The Director still reads a v2-shaped view of a v3 intent
 * plus each location's own world.
 */

function slugify(text: string, fallback: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || fallback
  );
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base.slice(0, 44)}-${n}`;
  taken.add(id);
  return id;
}

export function isFilmIntentV3(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  return o.schema === FILM_INTENT_V3_SCHEMA_ID || (Array.isArray(o.locations) && !("world" in o));
}

/** Intents saved before crowds existed carry none. */
export function migrateFilmIntentV2ToV3(v2: Omit<FilmIntentV2, "crowds"> & { crowds?: FilmIntentV2["crowds"] }): FilmIntentV3 {
  const taken = new Set<string>();
  const first: IntentLocation = { ...v2.world, id: uniqueId(slugify(v2.world.place, "place"), taken) };
  const locations: IntentLocation[] = [first];
  const byText = new Map<string, string>();
  const beats = v2.beats.map((b) => {
    const text = b.location?.trim();
    if (!text) {
      const { location: _drop, ...rest } = b;
      return rest;
    }
    const key = text.toLowerCase();
    let id = byText.get(key);
    if (!id) {
      id = uniqueId(slugify(text, "place"), taken);
      byText.set(key, id);
      if (locations.length < 12) locations.push({ ...v2.world, place: text.slice(0, 200), id });
      else id = locations[locations.length - 1]!.id;
    }
    return { ...b, location: id };
  });
  return FilmIntentV3Schema.parse({
    schema: FILM_INTENT_V3_SCHEMA_ID,
    title: v2.title,
    hook: v2.hook,
    logline: v2.logline,
    lang: v2.lang,
    genre: v2.genre,
    aspect: v2.aspect,
    duration: v2.duration,
    locations,
    cast: v2.cast,
    props: v2.props,
    crowds: v2.crowds ?? [],
    beats,
    sources: v2.sources,
  });
}

/** A v2 or v3 intent (already validated) as v3. */
export function toFilmIntentV3(intent: FilmIntentV2 | FilmIntentV3): FilmIntentV3 {
  return "locations" in intent ? intent : migrateFilmIntentV2ToV3(intent);
}

export function worldOfLocation(loc: IntentLocation): IntentWorld {
  const { id: _id, ...world } = loc;
  return world;
}

/** Key the Director groups beats by (the location text it sees in the view). */
export function locationKey(text: string | undefined): string {
  return (text ?? "").trim().toLowerCase().slice(0, 120);
}

export interface DirectorView {
  /** The v3 intent in the v2 shape the Director reads: world = first location. */
  intent: FilmIntentV2;
  /** Location key (as in the view's beats) → that location's world. */
  worldByLocation: Map<string, IntentWorld>;
  /** Location key → location id. */
  locationIdByKey: Map<string, string>;
}

export function directorViewOfIntent(v3: FilmIntentV3): DirectorView {
  const byId = new Map(v3.locations.map((l) => [l.id, l]));
  const worldByLocation = new Map<string, IntentWorld>();
  const locationIdByKey = new Map<string, string>();
  // Two locations may share a place text: the label carries the id so they stay apart.
  const placeCount = new Map<string, number>();
  for (const l of v3.locations) placeCount.set(locationKey(l.place), (placeCount.get(locationKey(l.place)) ?? 0) + 1);
  const label = (l: IntentLocation) => (placeCount.get(locationKey(l.place))! > 1 ? `${l.place.slice(0, 100)} (${l.id})` : l.place).slice(0, 120);
  for (const l of v3.locations) {
    worldByLocation.set(locationKey(label(l)), worldOfLocation(l));
    locationIdByKey.set(locationKey(label(l)), l.id);
  }
  let current = v3.locations[0]!;
  const beats = v3.beats.map((b) => {
    if (b.location) current = byId.get(b.location) ?? current;
    return { ...b, location: label(current) };
  });
  const intent: FilmIntentV2 = {
    schema: "mehan.film_intent/v2",
    title: v3.title,
    hook: v3.hook,
    logline: v3.logline,
    lang: v3.lang,
    genre: v3.genre,
    aspect: v3.aspect,
    duration: v3.duration,
    world: worldOfLocation(v3.locations[0]!),
    cast: v3.cast.map((c) => ({ ...c, look: c.look === "main" ? "alamehan" : c.look })),
    props: v3.props,
    crowds: v3.crowds,
    beats,
    sources: v3.sources,
  };
  return { intent, worldByLocation, locationIdByKey };
}

/** A stored intent (a v3 one, or a v2 one from an older film) as v3; null when it is neither. */
export function parseStoredFilmIntent(raw: unknown): FilmIntentV3 | null {
  if (raw === null || raw === undefined) return null;
  const v3 = FilmIntentV3Schema.safeParse(raw);
  if (v3.success) return v3.data;
  const v2 = FilmIntentV2Schema.safeParse(raw);
  return v2.success ? migrateFilmIntentV2ToV3(v2.data) : null;
}
