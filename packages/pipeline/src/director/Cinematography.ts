import type { CameraKeyframe, FilmIntentV2, FilmLook, InfographicHudWidget } from "@mehan-studio/schema";

/**
 * F8 cinematography: the shot recipe book, the editing tempo (a beat cut into 1.5–3 s shots),
 * the transitions between shots, the film's look, and the HUD graphics a line calls for.
 * Pure functions of the intent: the Director then keeps only the shots the framing gate accepts.
 */

type Preset = Extract<CameraKeyframe["framing"], { kind: "preset" }>;
export type Shot = Preset["shot"];
export type Move = NonNullable<Preset["move"]>;
type Mask = NonNullable<Preset["mask"]>;
type IntentBeat = FilmIntentV2["beats"][number];
type BeatFunction = IntentBeat["function"];
export type SubjectKind = "actor" | "small" | "big";
export type CutTransition = NonNullable<CameraKeyframe["transition"]>;

export interface ShotRecipe {
  id: string;
  /** What it looks like, for the shot list and the Owner. */
  label: string;
  shot: Shot;
  move?: Move;
  orbitDeg?: number;
  mask?: Exclude<Mask, "none">;
  dutchDeg?: number;
  /** Seen through a character's eyes: needs an onlooker in the scene. */
  pov?: boolean;
  /** Opens focused on something else and pulls focus to the subject. */
  rack?: boolean;
  kinds: readonly SubjectKind[];
  /** Beats it suits; any beat when omitted. */
  functions?: readonly BeatFunction[];
  /** Words in the line or the visual that ask for this shot. */
  cue?: RegExp;
}

const ALL: readonly SubjectKind[] = ["actor", "small", "big"];
const PROPS: readonly SubjectKind[] = ["small", "big"];

export const SHOT_RECIPES: readonly ShotRecipe[] = [
  { id: "establishing-arc", label: "Wide establishing arc", shot: "establishing_wide", move: "arc", kinds: ALL, functions: ["establish", "outro"] },
  { id: "crane-reveal", label: "Crane up and reveal", shot: "crane_reveal", kinds: ALL, functions: ["establish", "reveal", "climax", "outro"] },
  { id: "aerial-flyover", label: "Aerial fly-over", shot: "aerial_flyover", move: "arc", kinds: ["big", "actor"], functions: ["establish", "outro", "reveal"], cue: /\b(from above|across|city|cities|valley|kingdom|empire|landscape|whole (?:land|country|region)|kota|lembah|seluruh|kerajaan|wilayah)\b/i },
  { id: "valley-aerial", label: "High valley aerial", shot: "valley_aerial", kinds: ["big"], functions: ["establish", "outro"], cue: /\b(valley|mountains?|river|gorge|canyon|lembah|gunung|sungai|ngarai)\b/i },
  { id: "bird-eye", label: "Bird's-eye, straight down", shot: "bird_eye", move: "arc", kinds: ALL, functions: ["establish", "explain", "compare", "xray"], cue: /\b(above|overhead|map|layout|pattern|grid|plan|dari atas|peta|tata letak|pola)\b/i },
  { id: "top-down-insert", label: "Top-down insert", shot: "top_down", kinds: ["small"], functions: ["insert", "explain", "compare"] },
  { id: "isometric-diorama", label: "Isometric diorama", shot: "isometric_telephoto", move: "arc", kinds: ALL, functions: ["explain", "compare", "xray", "introduce"] },
  { id: "medium-two", label: "Medium two-shot", shot: "medium_two_shot", move: "arc", kinds: ["actor", "big"], functions: ["introduce", "explain", "compare", "outro"] },
  { id: "over-shoulder", label: "Over the shoulder", shot: "over_shoulder", kinds: ["actor"], functions: ["introduce", "explain", "action"] },
  { id: "low-angle-hero", label: "Low-angle hero push", shot: "low_angle_close_up", move: "push_in", kinds: ALL, functions: ["reveal", "climax", "react"] },
  { id: "worm-eye-giant", label: "Worm's-eye, towering", shot: "worm_eye", move: "push_in", kinds: ["big", "actor"], functions: ["reveal", "climax", "introduce"], cue: /\b(tall|taller|tallest|giant|huge|enormous|towering|tower|skyscraper|colossal|tinggi|raksasa|menara|menjulang|besar sekali)\b/i },
  { id: "tilt-up-reveal", label: "Tilt up from the base", shot: "establishing_wide", move: "tilt_up", kinds: ["big"], functions: ["reveal", "introduce", "establish"], cue: /\b(tall|towering|rises?|rising|height|tinggi|menjulang|menara|naik)\b/i },
  { id: "macro-insert", label: "Macro insert", shot: "macro_prop", move: "push_in", kinds: ["small"], functions: ["insert", "reveal", "explain", "xray"] },
  { id: "extreme-close-up", label: "Extreme close-up", shot: "extreme_close_up", move: "push_in", kinds: ALL, functions: ["insert", "reveal", "react", "xray"], cue: /\b(detail|details|tiny|eye|eyes|texture|inside|closer|rincian|detil|mata|tekstur|lebih dekat|kecil sekali)\b/i },
  { id: "profile-truck", label: "Profile, trucking", shot: "profile_side", move: "truck", kinds: ALL, functions: ["action", "explain", "introduce"] },
  { id: "wheel-height-track", label: "Wheel-height tracking", shot: "wheel_height", move: "truck", kinds: ["big", "actor"], functions: ["action", "establish", "climax"], cue: /\b(wheels?|road|rails?|track|race|racing|speed|rolls?|rolling|drives?|driving|roda|jalan|rel|balapan|melaju|ngebut|berjalan)\b/i },
  { id: "telephoto-chase", label: "Telephoto tracking", shot: "isometric_telephoto", move: "truck", orbitDeg: 70, kinds: ["big", "actor"], functions: ["action", "climax"], cue: /\b(chase|chasing|runs?|running|fast|faster|rush|kejar|lari|berlari|cepat)\b/i },
  { id: "crash-zoom", label: "Crash zoom", shot: "medium_two_shot", move: "crash_zoom", kinds: ALL, functions: ["reveal", "react", "climax"], cue: /\b(suddenly|boom|bang|shock|shocking|surpris\w*|explod\w*|tiba-tiba|kaget|meledak|mengejutkan)\b/i },
  { id: "dolly-zoom", label: "Dolly zoom (vertigo)", shot: "medium_two_shot", move: "dolly_zoom", kinds: ALL, functions: ["react", "reveal", "climax"], cue: /\b(realis\w*|realiz\w*|fear|afraid|terror|horror|vertigo|dread|sadar|takut|ngeri|mengerikan)\b/i },
  { id: "rack-focus", label: "Rack focus", shot: "medium_two_shot", rack: true, kinds: ALL, functions: ["explain", "compare", "reveal"], cue: /\b(but|however|meanwhile|while|behind|instead|tapi|namun|sementara|di balik|justru)\b/i },
  { id: "pov-binocular", label: "Binocular POV", shot: "pov", pov: true, mask: "binocular", kinds: PROPS, cue: /\b(binoculars?|spyglass|telescope|lookout|on the horizon|watch(?:es|ed)? from afar|teropong|mengintai|cakrawala)\b/i },
  { id: "pov-keyhole", label: "Keyhole POV", shot: "pov", pov: true, mask: "keyhole", kinds: ALL, cue: /\b(keyhole|peek\w*|peep\w*|secret\w*|spy|spies|lubang kunci|intip\w*|mengintip|rahasia)\b/i },
  { id: "pov-scope", label: "Scope POV", shot: "pov", pov: true, mask: "scope", kinds: PROPS, cue: /\b(scope|aim\w*|target\w*|sniper|crosshair|bidik\w*|sasaran|membidik)\b/i },
  { id: "viewfinder", label: "Camera viewfinder", shot: "medium_two_shot", mask: "viewfinder", kinds: ALL, cue: /\b(camera|photograph\w*|film(?:ed|ing)|record\w*|footage|kamera|memotret|merekam|rekaman)\b/i },
  { id: "first-person-hands", label: "First person, hands", shot: "first_person", pov: true, kinds: ["small"], functions: ["insert", "action", "explain"], cue: /\b(holds?|holding|hands?|press\w*|taps?|opens?|picks? up|grabs?|pegang|memegang|tangan|tekan|menekan|buka|membuka|ambil)\b/i },
  { id: "dutch-tension", label: "Dutch angle", shot: "medium_two_shot", dutchDeg: 12, move: "push_in", kinds: ALL, functions: ["react", "climax", "action"], cue: /\b(danger\w*|chaos|chaotic|panic\w*|wrong|crisis|storm|collapse\w*|bahaya|kacau|panik|salah|krisis|badai|runtuh)\b/i },
  { id: "pull-out-reveal", label: "Pull out to reveal", shot: "establishing_wide", move: "pull_out", kinds: ALL, functions: ["reveal", "outro", "climax"], cue: /\b(whole|entire|all of|bigger picture|in total|seluruh|semuanya|secara keseluruhan)\b/i },
  { id: "push-in-emphasis", label: "Slow push-in", shot: "medium_two_shot", move: "push_in", kinds: ALL, functions: ["explain", "reveal", "react"] },
  { id: "truck-along", label: "Truck along the line", shot: "isometric_telephoto", move: "truck", kinds: ALL, functions: ["explain", "compare", "action"], cue: /\b(along|row|rows|line of|queue|convoy|column|deret\w*|sepanjang|barisan|antrean|konvoi)\b/i },
  { id: "hero-orbit", label: "Low hero orbit", shot: "low_angle_close_up", move: "arc", orbitDeg: 40, kinds: ALL, functions: ["climax", "reveal"] },
  { id: "inside-look", label: "Inside look", shot: "extreme_close_up", move: "arc", kinds: PROPS, functions: ["xray", "explain"], cue: /\b(inside|engine|cross-section|cutaway|parts|mechanism|di dalam|mesin|penampang|komponen)\b/i },
  { id: "bird-eye-crash", label: "Overhead crash-in", shot: "top_down", move: "crash_zoom", kinds: ["small", "actor"], functions: ["react", "action"], cue: /\b(drops?|falls?|lands?|landing|jatuh|mendarat|terjatuh)\b/i },
  { id: "worm-eye-tilt", label: "Worm's-eye tilt-up", shot: "worm_eye", move: "tilt_up", kinds: ["big"], functions: ["establish", "reveal"], cue: /\b(sky|clouds?|stars?|above us|langit|awan|bintang)\b/i },
];

const BY_ID = new Map(SHOT_RECIPES.map((r) => [r.id, r]));

/** A recipe by id, or by a shot name (an intent may ask for "pov" or "crash zoom"). */
export function recipeById(id: string): ShotRecipe | undefined {
  const key = id.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return BY_ID.get(key) ?? SHOT_RECIPES.find((r) => r.shot.replace(/_/g, "-") === key || r.move?.replace(/_/g, "-") === key);
}

/**
 * The recipes that suit a shot of this beat, most fitting first: those whose cue words the beat
 * uses, then those made for its function. Recipes that need an onlooker are left out without one.
 */
export function recipesForBeat(b: Pick<IntentBeat, "narration" | "visual" | "function">, kind: SubjectKind, hasOnlooker: boolean): ShotRecipe[] {
  const text = `${b.visual} ${b.narration}`;
  const fits = (r: ShotRecipe) => r.kinds.includes(kind) && (!r.pov || hasOnlooker);
  const cued = SHOT_RECIPES.filter((r) => fits(r) && r.cue?.test(text));
  const made = SHOT_RECIPES.filter((r) => fits(r) && !r.cue && r.functions?.includes(b.function));
  const loose = SHOT_RECIPES.filter((r) => fits(r) && !r.cue && !r.functions);
  return [...new Set([...cued, ...made, ...loose])];
}

/**
 * Editing tempo: where a beat is cut into shots. A shot lasts about 2.1 s (1.8 s in high-energy
 * beats, 2.7 s in calm ones), never under 4 words; cuts land on phrase starts when one is near.
 */
export function shotCutsForBeat(b: Pick<IntentBeat, "narration" | "energy">, phraseStarts: readonly number[]): number[] {
  const words = b.narration.trim().split(/\s+/).filter(Boolean).length;
  const target = b.energy === "high" ? 1.8 : b.energy === "low" ? 2.7 : 2.1;
  const sec = Math.max(2.4, words * 0.36 + 0.6);
  const n = Math.max(1, Math.min(5, Math.round(sec / target)));
  const cuts = [0];
  for (let k = 1; k < n; k += 1) {
    const last = cuts[cuts.length - 1]!;
    const fits = (w: number) => w - last >= 4 && words - w >= 4;
    const even = Math.round((k * words) / n);
    const near = phraseStarts.filter((p) => p > 0 && Math.abs(p - even) <= 2 && fits(p));
    const w = near.length > 0 ? near.reduce((a, p) => (Math.abs(p - even) < Math.abs(a - even) ? p : a)) : even;
    if (fits(w)) cuts.push(w);
  }
  return cuts;
}

const TIME_JUMP = /\b(years? later|decades? later|centuries later|hours? later|days? later|months? later|the next (?:day|morning|year)|fast[- ]forward|by \d{4}|tahun kemudian|bertahun-tahun|abad kemudian|jam kemudian|hari kemudian|keesokan(?: harinya)?|pada tahun \d{4})\b/i;
const ELSEWHERE = /\b(meanwhile|elsewhere|at the same time|on the other side|sementara itu|di tempat lain|di sisi lain)\b/i;
const LIKENESS = /\b(just like|the same as|similar to|likewise|sama seperti|mirip|serupa)\b/i;
const FLASHY = /\b(flash|lightning|boom|explo\w*|blast|kilat|petir|ledak\w*)\b/i;

/** How a beat's first shot arrives: asked for by the intent, or read from the beat. */
export function transitionForBeat(b: IntentBeat, prev: IntentBeat | undefined, newLocation: boolean): CutTransition {
  if (b.transition) return b.transition;
  if (!prev) return "cut";
  const text = `${b.narration} ${b.visual}`;
  if (TIME_JUMP.test(text)) return "time";
  if ((b.function === "climax" || b.function === "reveal") && (b.energy === "high" || FLASHY.test(text))) return "flash";
  if (newLocation && LIKENESS.test(text)) return "match";
  if (ELSEWHERE.test(text) || (newLocation && b.energy !== "low") || (b.function === "action" && b.energy === "high")) return "whip";
  return "cut";
}

/**
 * The film's look from its world: saturation and contrast from the mood, warmth from the time of
 * day and era, haze over far landscapes and fog, tilt-shift for the miniature feel of a whole
 * town seen from above.
 */
export function resolveFilmLook(world: FilmIntentV2["world"]): FilmLook {
  const mood = world.mood;
  let saturation = { warm: 1.08, calm: 0.98, playful: 1.16, wonder: 1.1, tense: 0.9, mysterious: 0.86, epic: 1.04, melancholy: 0.8, clinical: 0.9 }[mood] ?? 1;
  let contrast = { warm: 1.02, calm: 0.97, playful: 1.03, wonder: 1.04, tense: 1.1, mysterious: 1.08, epic: 1.1, melancholy: 0.95, clinical: 1.02 }[mood] ?? 1;
  let warmth = { dawn: 0.2, morning: 0.08, noon: 0, afternoon: 0.12, golden_hour: 0.35, dusk: 0.22, night: -0.22 }[world.timeOfDay] ?? 0;
  if (mood === "clinical") warmth -= 0.15;
  if (mood === "melancholy" || mood === "mysterious") warmth -= 0.08;
  const era = world.era?.toLowerCase() ?? "";
  if (/\b(?:1[0-8]\d\d|19[0-4]\d)s?\b|\b(?:ancient|medieval|victorian|roman|old|historic|kuno|zaman|abad|kolonial|perang dunia|world wars?)\b/.test(era)) {
    warmth += 0.18;
    saturation *= 0.9;
  }
  const far = world.scale === "valley" || world.scale === "landscape" || world.scale === "vast" || world.scale === "planet";
  let haze = far && world.setting !== "indoor" && world.setting !== "space" ? 0.4 : world.scale === "village" || world.scale === "street" ? 0.15 : 0;
  if (world.weather === "fog") haze = Math.max(haze, 0.55);
  if (world.setting === "underwater") haze = Math.max(haze, 0.5);
  if (world.weather === "blizzard" || world.weather === "snow") {
    haze = Math.max(haze, 0.35);
    warmth -= 0.15;
    saturation *= 0.92;
  }
  if (world.weather === "heat") warmth += 0.15;
  const tiltShift01 = world.scale === "village" || world.scale === "street" ? 0.5 : world.scale === "tabletop" ? 0.35 : 0;
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    id: `look-${mood}-${world.timeOfDay}`.replace(/_/g, "-"),
    saturation: r(Math.max(0.4, Math.min(1.6, saturation))),
    contrast: r(Math.max(0.8, Math.min(1.3, contrast))),
    warmth: r(Math.max(-0.6, Math.min(0.6, warmth))),
    tiltShift01,
    haze01: r(haze),
    ...(mood === "tense" || mood === "mysterious" || mood === "epic" ? { vignette01: 0.5 } : {}),
  };
}

type HudInput = NonNullable<IntentBeat["hud"]>;

/**
 * HUD graphics a line calls for when the intent gives none: a year → a calendar, a myth or a
 * fact checked → a stamp, an hour → a clock, a trip from A to B → a route map, the past → an
 * archival photo, a record → a badge. Returns null when nothing reads as one.
 */
export function autoHudForBeat(b: Pick<IntentBeat, "narration" | "visual" | "function">): HudInput | null {
  const text = `${b.narration} ${b.visual}`;
  const route = text.match(/\bfrom ([A-Z][\p{L}-]+(?: [A-Z][\p{L}-]+)?) to ([A-Z][\p{L}-]+(?: [A-Z][\p{L}-]+)?)/u) ?? text.match(/\bdari ([A-Z][\p{L}-]+(?: [A-Z][\p{L}-]+)?) (?:ke|menuju|sampai) ([A-Z][\p{L}-]+(?: [A-Z][\p{L}-]+)?)/u);
  if (route) return { kind: "map", from: route[1]!.slice(0, 32), to: route[2]!.slice(0, 32), label: "Route" };
  if (/\b(myth|not true|false|wrong|actually|mitos|tidak benar|keliru|salah kaprah)\b/i.test(text)) return { kind: "cross", label: /\bmitos|keliru|salah|tidak\b/i.test(text) ? "Mitos" : "Myth" };
  if (/\b(it'?s true|in fact|proven|confirmed|ternyata benar|terbukti|fakta)\b/i.test(text)) return { kind: "check", label: /\bterbukti|fakta|benar\b/i.test(text) ? "Fakta" : "Fact" };
  const clock = text.match(/\b(?:at|pukul|jam)\s+(\d{1,2})(?:[.:](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|pagi|siang|sore|malam)?/i);
  if (clock) {
    let h = Number(clock[1]);
    if (/p\.?m|sore|malam/i.test(clock[3] ?? "") && h < 12) h += 12;
    if (h <= 24) return { kind: "clock", from: String(Math.max(0, h - 3)), to: `${h}${clock[2] ? `:${clock[2]}` : ""}`, label: clock[0].trim().slice(0, 48) };
  }
  const year = text.match(/\b(1[0-9]\d\d|20[0-4]\d)\b/);
  if (year) {
    if (/\b(photo\w*|archive\w*|history|historic\w*|old|ancient|sejarah|foto|arsip|kuno|dahulu|dulu)\b/i.test(text) && Number(year[1]) < 1980) {
      return { kind: "photo", label: year[1]!, value: "" };
    }
    return { kind: "calendar", value: year[1]!, label: "" };
  }
  if (/\b(record|first ever|the first|world'?s (?:largest|biggest|tallest|fastest)|rekor|pertama kali|terbesar di dunia|tercepat)\b/i.test(text)) {
    return { kind: "badge", label: /\brekor|pertama|terbesar|tercepat\b/i.test(text) ? "Rekor" : "Record" };
  }
  return null;
}

/** A HUD widget for the new F8 kinds (the older kinds stay in the Director's own mapping). */
export function graphicHudWidget(
  hud: HudInput,
  base: Pick<InfographicHudWidget, "id" | "at" | "durationSec" | "popSfx">,
  portrait: boolean,
): InfographicHudWidget | null {
  const title = hud.label?.slice(0, 64) || undefined;
  const t = title ? { title } : {};
  switch (hud.kind) {
    case "badge":
      return { ...base, kind: "badge", position: portrait ? "top_center" : "top_left", ...t };
    case "check":
    case "cross":
      return { ...base, kind: hud.kind === "check" ? "stamp_check" : "stamp_cross", position: "center_top", ...t };
    case "chart": {
      const items = hud.items?.length ? hud.items : parseChartValue(hud.value);
      if (!items || items.length === 0) return null;
      return { ...base, kind: "mini_chart", position: "top_center", chartValues: items.slice(0, 6), ...t };
    }
    case "photo":
      return { ...base, kind: "archival_photo", position: "center_top", ...t, ...(hud.value ? { subtitle: hud.value.slice(0, 80) } : {}) };
    case "calendar": {
      const dateText = (hud.to ?? hud.value ?? hud.label ?? "").slice(0, 24);
      if (!dateText) return null;
      return { ...base, kind: "calendar", position: portrait ? "top_center" : "top_right", dateText, ...(hud.from ? { dateFromText: hud.from.slice(0, 24) } : {}), ...(hud.label && hud.label !== dateText ? { title: hud.label.slice(0, 64) } : {}) };
    }
    case "clock": {
      const h = (s: string | undefined) => {
        const m = s?.match(/(\d{1,2})(?:[.:](\d{2}))?/);
        return m ? Math.min(24, Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0)) : undefined;
      };
      const to = h(hud.to ?? hud.value) ?? 12;
      const from = h(hud.from) ?? Math.max(0, to - 3);
      return { ...base, kind: "clock", position: portrait ? "top_center" : "top_right", clockFromH: from, clockToH: to, ...t };
    }
    case "map":
      return {
        ...base,
        kind: "map_route",
        position: "top_center",
        leftLabel: (hud.from ?? "A").slice(0, 32),
        rightLabel: (hud.to ?? "B").slice(0, 32),
        ...t,
      };
    default:
      return null;
  }
}

/** "1900: 3, 1950: 7, 2000: 12" → chart bars. */
function parseChartValue(v: string | undefined): { label: string; value: number }[] | undefined {
  if (!v) return undefined;
  const out = [...v.matchAll(/([^:,;]+):\s*(\d+(?:\.\d+)?)/g)].map((m) => ({ label: m[1]!.trim().slice(0, 16), value: Number(m[2]) }));
  return out.length > 0 ? out : undefined;
}
