import type { FilmIntentV2, LightPlan, SceneDocumentV1 } from "@mehan-studio/schema";
import { planetForWorld } from "../registries/worlds.js";

/**
 * Look Resolver: derives the light plan from what the intent says about the world (time of
 * day, weather, indoor/outdoor/abstract). Outdoors the sun (or moon) sets key direction,
 * colour and strength and the sky sets the bounce; weather dims the key and thickens the air;
 * indoors the key is window light and motivated practicals carry the night; abstract sets get
 * an even studio light. No film carries hand-tuned numbers: everything comes from these rules.
 */

type World = FilmIntentV2["world"];
type Time = World["timeOfDay"];
type Weather = World["weather"];

interface SunState {
  elev: number;
  az: number;
  key: number;
  sky: number;
  rim: number;
  keyColor: string;
}

const SUN: Record<Time, SunState> = {
  dawn: { elev: 7, az: -70, key: 1.6, sky: 0.7, rim: 2.0, keyColor: "#ffc89a" },
  morning: { elev: 30, az: -45, key: 2.7, sky: 1.0, rim: 1.4, keyColor: "#fff1dc" },
  noon: { elev: 64, az: -15, key: 3.0, sky: 1.1, rim: 1.3, keyColor: "#fffaf0" },
  afternoon: { elev: 38, az: 35, key: 2.8, sky: 1.0, rim: 1.4, keyColor: "#fff0d8" },
  golden_hour: { elev: 12, az: 60, key: 2.5, sky: 0.8, rim: 2.1, keyColor: "#ffbf73" },
  dusk: { elev: 4, az: 75, key: 1.5, sky: 0.6, rim: 2.0, keyColor: "#ff9a5c" },
  night: { elev: 38, az: -30, key: 0.75, sky: 0.4, rim: 1.1, keyColor: "#9fb6ff" },
};

interface WeatherState {
  key: number;
  sky: number;
  fogDensity: number;
  exposure: number;
}

const WEATHER: Record<Weather, WeatherState> = {
  clear: { key: 1, sky: 1, fogDensity: 0.006, exposure: 1 },
  overcast: { key: 0.4, sky: 1.15, fogDensity: 0.014, exposure: 1.08 },
  rain: { key: 0.35, sky: 1.0, fogDensity: 0.02, exposure: 1.1 },
  storm: { key: 0.25, sky: 0.85, fogDensity: 0.026, exposure: 1.12 },
  snow: { key: 0.6, sky: 1.15, fogDensity: 0.022, exposure: 0.78 },
  fog: { key: 0.35, sky: 1.1, fogDensity: 0.045, exposure: 1.02 },
  autumn_leaves: { key: 1, sky: 1, fogDensity: 0.01, exposure: 1 },
  embers: { key: 0.8, sky: 0.8, fogDensity: 0.02, exposure: 1.05 },
  // A whiteout: the key is lost in snow, the air is thick and bright.
  blizzard: { key: 0.3, sky: 1.2, fogDensity: 0.048, exposure: 0.85 },
  // Hard, bleached sun and a warm haze low on the ground.
  heat: { key: 1.15, sky: 0.95, fogDensity: 0.012, exposure: 1.0 },
};

const WARM_PRACTICAL = "#ffcf8a";
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Linear blend of two #rrggbb colours. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

interface SkyBase {
  zenith: string;
  mid: string;
  horizon: string;
  cloud: string;
  intensity: number;
}

/** Clear-sky colours by time of day: dusk is warm at the horizon, night is deep blue. */
const SKY: Record<Time, SkyBase> = {
  dawn: { zenith: "#3d5a8a", mid: "#c49aa6", horizon: "#f6c9a4", cloud: "#ffd9c4", intensity: 1.2 },
  morning: { zenith: "#3577c8", mid: "#86bfeb", horizon: "#dbeaf5", cloud: "#ffffff", intensity: 1.4 },
  noon: { zenith: "#2b74d8", mid: "#6cb8f4", horizon: "#dceefa", cloud: "#ffffff", intensity: 1.45 },
  afternoon: { zenith: "#2f6fc6", mid: "#7cb7e8", horizon: "#e2ecf2", cloud: "#ffffff", intensity: 1.4 },
  golden_hour: { zenith: "#2d589e", mid: "#dc9368", horizon: "#fce0b2", cloud: "#ffe4be", intensity: 1.35 },
  dusk: { zenith: "#262c5a", mid: "#b2607a", horizon: "#f4995e", cloud: "#eea07e", intensity: 1.15 },
  night: { zenith: "#13264c", mid: "#22396a", horizon: "#3c5684", cloud: "#5a7398", intensity: 0.95 },
};

/** How grey each weather paints the sky (colour, share of the clear sky it replaces). */
const WEATHER_SKY: Record<Weather, { grey: string; amount: number }> = {
  clear: { grey: "#ffffff", amount: 0 },
  overcast: { grey: "#9aa4ae", amount: 0.72 },
  rain: { grey: "#7b8794", amount: 0.8 },
  storm: { grey: "#5b6470", amount: 0.86 },
  snow: { grey: "#cdd5de", amount: 0.8 },
  fog: { grey: "#c3cbd3", amount: 0.85 },
  autumn_leaves: { grey: "#e8c9a0", amount: 0.15 },
  embers: { grey: "#6a3a28", amount: 0.55 },
  blizzard: { grey: "#e3e8ee", amount: 0.92 },
  heat: { grey: "#f3d6a0", amount: 0.3 },
};

const snowy = (w: World) => w.weather === "snow" || w.weather === "blizzard";

type Builder = SceneDocumentV1["environment"]["builder"];

function groundFor(builder: Builder, world: World): string {
  if (snowy(world)) return "#e9eff5";
  if (world.weather === "heat") return "#b99c67";
  if (builder === "coastal_water") return "#3a7ca8";
  if (builder === "planet_surface") return "#c9a879";
  if (world.weather === "autumn_leaves") return "#a8783e";
  if (builder === "exterior_road" || builder === "exterior_trench") return "#6f7268";
  return "#7ea874";
}

function skyFor(world: World, builder: Builder): NonNullable<LightPlan["sky"]> {
  const base = SKY[world.timeOfDay];
  const night = world.timeOfDay === "night";
  const wx = WEATHER_SKY[world.weather];
  // At night the weather's grey is a dark grey: overcast nights stay night.
  const grey = night ? mixHex(wx.grey, "#0c1424", 0.78) : wx.grey;
  const paint = (c: string) => mixHex(c, grey, wx.amount);
  const horizon = paint(base.horizon);
  const lowSun = world.timeOfDay === "dusk" || world.timeOfDay === "dawn" || world.timeOfDay === "golden_hour";
  let ground = groundFor(builder, world);
  if (lowSun && !snowy(world)) ground = mixHex(ground, "#9e7a52", 0.35);
  if (night) ground = mixHex(ground, "#1a2438", 0.62);
  const snow = snowy(world);
  // Stars come out on clear nights and fade in at dusk.
  const stars = world.weather === "clear" ? (night ? 0.9 : world.timeOfDay === "dusk" ? 0.2 : 0) : 0;
  return {
    zenithHex: paint(base.zenith),
    midHex: paint(base.mid),
    horizonHex: horizon,
    groundHex: ground,
    ridgeFarHex: mixHex(snow ? "#dfe7ef" : "#88add0", horizon, 0.45),
    ridgeNearHex: mixHex(snow ? "#6f7d8c" : night ? "#142238" : "#5d8d6c", horizon, 0.25),
    sunHex: SUN[world.timeOfDay].keyColor,
    cloudHex: paint(base.cloud),
    intensity: r2(base.intensity * (wx.amount > 0.6 ? 0.92 : 1)),
    clouds: !(night && world.weather === "clear"),
    ...(stars > 0 ? { stars } : {}),
    // At an insect's scale the horizon is grass, not mountains.
    ...(builder === "micro_world" ? { ridges: false } : {}),
  };
}

/** Under water: light falls from the surface, the water swallows colour with distance. */
function underwaterPlan(world: World): LightPlan {
  const night = world.timeOfDay === "night";
  const deep = /(deep|abyss|trench|dalam)/i.test(world.place);
  const k = night ? 0.25 : deep ? 0.6 : 1;
  return {
    sunElevationDeg: 78,
    sunAzimuthDeg: -20,
    key: r2(2.2 * k),
    fill: r2(0.8 * k),
    hemi: r2(1.1 * k),
    rim: 0.7,
    practical: night ? 1.6 : 0,
    keyColorHex: "#c4f5ff",
    practicalColorHex: WARM_PRACTICAL,
    exposure: night ? 1.25 : 1.05,
    cameraFill: night ? 0.8 : 0.35,
    fogColorHex: night ? "#04202e" : deep ? "#0a3550" : "#0f5f7a",
    fogDensity: deep ? 0.065 : 0.045,
    sky: {
      zenithHex: night ? "#0e3a4c" : "#86e3f0",
      midHex: night ? "#072a3a" : "#2390b2",
      horizonHex: night ? "#04202e" : deep ? "#0a3550" : "#0f5f7a",
      groundHex: night ? "#021219" : "#093d52",
      ridgeFarHex: "#0f5f7a",
      ridgeNearHex: "#0f5f7a",
      sunHex: "#e0fbff",
      cloudHex: "#86e3f0",
      intensity: 1,
      clouds: false,
      ridges: false,
    },
    indoor: false,
  };
}

/** In space: one hard sun, black sky full of stars, a planet hanging in it, no air at all. */
function spacePlan(world: World): LightPlan {
  return {
    sunElevationDeg: 28,
    sunAzimuthDeg: -50,
    key: 3.4,
    fill: 0.12,
    hemi: 0.18,
    rim: 2.4,
    practical: 0,
    keyColorHex: "#fffaf2",
    practicalColorHex: WARM_PRACTICAL,
    exposure: 1.0,
    cameraFill: 0.55,
    fogColorHex: "#05070f",
    fogDensity: 0,
    sky: {
      zenithHex: "#02040b",
      midHex: "#26305a",
      horizonHex: "#070a16",
      groundHex: "#020308",
      ridgeFarHex: "#070a16",
      ridgeNearHex: "#070a16",
      sunHex: "#fffaf2",
      cloudHex: "#070a16",
      intensity: 1,
      clouds: false,
      ridges: false,
      void: true,
      stars: 1,
      planet: planetForWorld(world),
    },
    indoor: false,
  };
}

const LIGHT_SOURCE = /\b(candles?|candlesticks?|lamps?|lanterns?|torch(es)?|bulbs?|lights?|fireplace|campfire|bonfire|fire|brazier|chandelier|streetlamps?|streetlights?|neon|beacon|lighthouse|glowsticks?|glow ?sticks?)\b/;

/** True when a prop is itself a light source (it should light what stands around it). */
export function isLightSourceName(text: string): boolean {
  return LIGHT_SOURCE.test(text.toLowerCase().replace(/[-_]/g, " "));
}

export function resolveLightPlan(world: World, builder: SceneDocumentV1["environment"]["builder"]): LightPlan {
  if (builder === "underwater_reef") return underwaterPlan(world);
  if (builder === "space_void") return spacePlan(world);
  const studio = world.setting === "abstract" || builder === "editorial_cyclorama" || builder === "whitebox_arena";
  if (studio) {
    return { sunElevationDeg: 45, sunAzimuthDeg: -35, key: 2.3, fill: 0.8, hemi: 0.95, rim: 1.6, practical: 0, exposure: 0.9, cameraFill: 0.2, indoor: true };
  }
  const sun = SUN[world.timeOfDay];
  const w = WEATHER[world.weather];
  const night = world.timeOfDay === "night";
  const lowSun = world.timeOfDay === "dusk" || world.timeOfDay === "dawn";
  const indoor = world.setting === "indoor" || builder === "interior_room";

  if (indoor) {
    // Window light by day, motivated practicals by night; the weather outside still dims the window.
    const windowKey = night ? 0.3 : sun.key * 0.62 * Math.max(0.55, w.key);
    // Night bounce keeps the corners readable: at 0.55 the walls away from a candle fell to
    // black (Film QA crushed shadows 8-14 % against the reference's 0-5 %).
    const bounce = night ? 0.75 : lowSun ? 0.55 : 0.85 * Math.min(1.1, w.sky);
    return {
      sunElevationDeg: night ? 30 : Math.max(18, sun.elev),
      sunAzimuthDeg: sun.az,
      key: r2(windowKey),
      fill: r2(bounce * 0.7),
      hemi: r2(bounce),
      rim: r2(night ? 0.9 : 1.3),
      practical: r2(night ? 3.2 : lowSun ? 2.0 : 0.45),
      keyColorHex: night ? "#9fb6ff" : sun.keyColor,
      practicalColorHex: WARM_PRACTICAL,
      exposure: r2(night ? 1.05 : 1),
      cameraFill: night ? 0.6 : lowSun ? 0.4 : 0.2,
      fogColorHex: night ? "#141a26" : "#c9c2b8",
      fogDensity: 0.002,
      indoor: true,
    };
  }

  const key = sun.key * w.key;
  const hemi = sun.sky * w.sky;
  const sky = skyFor(world, builder);
  return {
    sunElevationDeg: sun.elev,
    sunAzimuthDeg: sun.az,
    key: r2(key),
    fill: r2(hemi * 0.72),
    hemi: r2(hemi),
    rim: r2(sun.rim * (w.key < 0.6 ? 0.75 : 1)),
    practical: r2(night ? 1.8 : 0),
    keyColorHex: sun.keyColor,
    practicalColorHex: WARM_PRACTICAL,
    exposure: r2(w.exposure * (night ? 1.3 : lowSun ? 1.1 : 1)),
    cameraFill: night ? 0.9 : lowSun ? 0.4 : 0.2,
    // Fog matches the dome horizon so the ground dissolves into the sky without a seam.
    fogColorHex: sky.horizonHex,
    fogDensity: r2(w.fogDensity * (night ? 1.6 : 1) * 1000) / 1000,
    ...(snowy(world) ? { groundTintHex: night ? "#9aa8bc" : "#eef3f8" } : {}),
    // Heat bakes the ground to sand.
    ...(world.weather === "heat" ? { groundTintHex: "#d6b57a" } : {}),
    sky,
    indoor: false,
  };
}
