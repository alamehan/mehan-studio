import { type EpisodeWordMap, resolveTimeAnchor, type SceneDocumentV1 } from "@mehan-studio/schema";
import { buildPacedWordMap, evaluateFraming } from "./FramingGate.js";

/**
 * The F8 cinematic score: twelve points a directed film earns from its shot list, edit, graphics,
 * look, effects and sound, read from the scene (no render). The F8 gate is 11 of 12 on each of
 * the six reference-topic briefs.
 */
export interface CinematicPoint {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}
export interface CinematicScore {
  total: number;
  points: CinematicPoint[];
  /** Shot lengths in seconds at the paced reading speed (≈2.8 words/s). */
  shotLengthsSec: number[];
  medianShotSec: number;
  /** Cuts per minute of film (the plan asks for 25–40). */
  shotsPerMinute: number;
}

const WIDE = new Set(["establishing_wide", "crane_reveal", "aerial_flyover", "valley_aerial", "bird_eye", "isometric_telephoto"]);
const CLOSE = new Set(["macro_prop", "extreme_close_up", "low_angle_close_up", "first_person"]);
const SIGNATURE_SHOTS = new Set(["pov", "first_person", "extreme_close_up", "macro_prop", "aerial_flyover", "wheel_height", "bird_eye", "worm_eye", "profile_side"]);
const SIGNATURE_MOVES = new Set(["crash_zoom", "dolly_zoom", "tilt_up", "truck"]);
const GRAPHIC_KINDS = new Set(["badge", "stamp_check", "stamp_cross", "mini_chart", "archival_photo", "calendar", "clock", "map_route"]);

function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function scoreCinematic(
  scene: SceneDocumentV1,
  opts: { wordMap?: EpisodeWordMap; focusByBeat?: Readonly<Record<string, string>> } = {},
): CinematicScore {
  const wm = opts.wordMap ?? buildPacedWordMap(scene);
  const timed = scene.cameraTrack.map((kf) => ({ kf, sec: resolveTimeAnchor(kf.at, wm).sec })).sort((a, b) => a.sec - b.sec);
  const shotLengthsSec = timed.map((t, i) => +((timed[i + 1]?.sec ?? wm.totalDurationSec) - t.sec).toFixed(2)).filter((x) => x > 0.05);
  const medianShotSec = +median(shotLengthsSec).toFixed(2);
  const longest = Math.max(0, ...shotLengthsSec);
  const presets = scene.cameraTrack.flatMap((k) => (k.framing.kind === "preset" ? [k.framing] : []));
  const shots = new Set(presets.map((p) => p.shot));
  const signatures = new Set<string>([
    ...presets.filter((p) => SIGNATURE_SHOTS.has(p.shot)).map((p) => p.shot),
    ...presets.filter((p) => p.move && SIGNATURE_MOVES.has(p.move)).map((p) => p.move!),
    ...presets.filter((p) => p.mask && p.mask !== "none").map((p) => `mask:${p.mask}`),
    ...presets.filter((p) => p.rackFromId).map(() => "rack_focus"),
    ...presets.filter((p) => p.dutchDeg).map(() => "dutch"),
  ]);
  const moving = presets.filter((p) => p.move || p.shot === "pov" || p.shot === "first_person").length;
  const cutKinds = new Set<string>([
    ...scene.cameraTrack.map((k) => k.transition).filter((t): t is NonNullable<typeof t> => Boolean(t && t !== "cut" && t !== "glide")),
    ...scene.scenes.map((a) => a.transition).filter((t) => t !== "cut"),
  ]);
  const widgets = scene.hudTrack ?? [];
  const widgetKinds = new Set(widgets.map((w) => w.kind));
  const look = scene.look;
  const lookActive = Boolean(
    look && (Math.abs(look.saturation - 1) > 0.02 || Math.abs(look.contrast - 1) > 0.02 || Math.abs(look.warmth) > 0.02 || look.haze01 > 0 || look.tiltShift01 > 0),
  );
  const vfx = scene.beats.flatMap((b) => b.propActions.filter((a) => a.vfx && a.vfx !== "none").map((a) => a.vfx!));
  const weather = scene.scenes.some((a) => Boolean(a.environment.weather && a.environment.weather !== "none"));
  const sfx = scene.beats.reduce((n, b) => n + b.sfxCues.length, 0);
  const framingFails = evaluateFraming(scene, { wordMap: wm, ...(opts.focusByBeat ? { focusByBeat: opts.focusByBeat } : {}) }).issues.filter((i) => i.severity === "fail");

  const points: CinematicPoint[] = [
    { id: "variety", label: "Shot variety", ok: shots.size >= 6, detail: `${shots.size} kinds of shot` },
    {
      id: "tempo",
      label: "Editing tempo",
      ok: medianShotSec >= 1.5 && medianShotSec <= 3.2 && longest <= 6.5,
      detail: `median ${medianShotSec} s, longest ${longest.toFixed(1)} s over ${shotLengthsSec.length} shots`,
    },
    {
      id: "framing",
      label: "Clean framing",
      ok: framingFails.length === 0,
      detail: framingFails.length === 0 ? "0 framing fails" : `${framingFails.length} framing fails (${framingFails[0]!.beatId ?? "film"}: ${framingFails[0]!.message})`,
    },
    { id: "motion", label: "The camera moves", ok: presets.length > 0 && moving / presets.length >= 0.85, detail: `${moving} of ${presets.length} shots move` },
    { id: "signature", label: "Signature shots", ok: signatures.size >= 2, detail: [...signatures].join(", ") || "none" },
    {
      id: "scale",
      label: "Wide and close",
      ok: presets.some((p) => WIDE.has(p.shot)) && presets.some((p) => CLOSE.has(p.shot)),
      detail: `${presets.filter((p) => WIDE.has(p.shot)).length} wide, ${presets.filter((p) => CLOSE.has(p.shot)).length} close`,
    },
    { id: "transitions", label: "Transitions", ok: cutKinds.size >= 2, detail: [...cutKinds].join(", ") || "hard cuts only" },
    { id: "hud", label: "HUD graphics", ok: widgets.length >= 2, detail: `${widgets.length} graphics` },
    {
      id: "hud-variety",
      label: "Graphic variety",
      ok: widgetKinds.size >= 2 && [...widgetKinds].some((k) => GRAPHIC_KINDS.has(k)),
      detail: [...widgetKinds].join(", ") || "none",
    },
    { id: "look", label: "Film look", ok: lookActive, detail: look ? `sat ${look.saturation}, contrast ${look.contrast}, warmth ${look.warmth}, haze ${look.haze01}, tilt-shift ${look.tiltShift01}` : "none" },
    { id: "effects", label: "Effects", ok: vfx.length >= 2 || (vfx.length >= 1 && weather), detail: `${vfx.length} effect cues${weather ? " + weather" : ""}` },
    {
      id: "sound",
      label: "Music and sound",
      ok: Boolean(scene.music) && sfx >= Math.ceil(scene.beats.length / 2),
      detail: `${scene.music ? "music" : "no music"}, ${sfx} sound cues over ${scene.beats.length} beats`,
    },
  ];
  const shotsPerMinute = +((shotLengthsSec.length * 60) / Math.max(1, wm.totalDurationSec)).toFixed(1);
  return { total: points.filter((p) => p.ok).length, points, shotLengthsSec, medianShotSec, shotsPerMinute };
}
