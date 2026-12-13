import type { SceneDocumentV1 } from "@mehan-studio/schema";

/**
 * External AIs often answer Stage 4 in a flat, timeline-style shape (`position`, `assetId`,
 * `startSec`/`endSec`, camera `position`/`target`) instead of SceneDocumentV1's anchored shape
 * (`source` + `placement`, `at` + `clip`, `at` + `durationSec`, `at` + `framing`). This turns that
 * flat shape into the real one, item by item, and leaves items already in the real shape alone.
 */

type Obj = Record<string, unknown>;
type Vec3 = [number, number, number];

const FACE_EXPRESSIONS = new Set(["neutral", "happy", "laugh", "shock", "panic_sweat", "angry", "smug", "focused", "idea", "tired"]);
const ALIGNS = new Set(["center", "left", "right", "front", "back"]);
const HUD_KINDS = new Set([
  "elevation_race_map", "hero_stage_pill", "gauge_meter", "versus_bar", "floating_counter", "badge", "stamp_check",
  "stamp_cross", "mini_chart", "archival_photo", "calendar", "clock", "map_route",
]);

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const clip = (s: string | undefined, max: number) => (s ? s.slice(0, max) : undefined);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const vec3 = (v: unknown): Vec3 | undefined =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n)) ? (v as Vec3) : undefined;
const hex = (v: unknown): number | undefined => {
  const n = num(v);
  if (n !== undefined && Number.isInteger(n) && n >= 0 && n <= 0xffffff) return n;
  const s = str(v);
  return s && /^#[0-9a-fA-F]{6}$/.test(s) ? Number.parseInt(s.slice(1), 16) : undefined;
};
const drop = <T extends Obj>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export interface LooseSceneConversion {
  doc: Obj;
  /** What was converted or left out, in plain words. */
  notes: string[];
  converted: boolean;
}

export function normalizeLooseSceneReply(raw: Obj, base: SceneDocumentV1): LooseSceneConversion {
  const notes: string[] = [];
  const doc: Obj = { ...raw };
  let converted = false;

  const rawBeats = Array.isArray(raw.beats) ? (raw.beats.filter(isObj) as Obj[]) : [];
  const beatStart = new Map<string, number>();
  for (const b of rawBeats) {
    const id = str(b.id);
    const s = num(b.startSec);
    if (id && s !== undefined) beatStart.set(id, s);
  }
  const beatAt = (beatId: string | undefined, sec?: number): Obj => {
    if (beatId && /^b\d{2,3}$/.test(beatId)) {
      const start = beatStart.get(beatId);
      const offset = sec !== undefined && start !== undefined ? clamp(sec - start, 0, 30) : 0;
      return { kind: "word", beatId, wordIndex: 0, offsetSec: Math.round(offset * 100) / 100 };
    }
    return { kind: "sec", sec: clamp(sec ?? 0, 0, 180) };
  };
  const beatOfSec = (sec: number | undefined): string | undefined => {
    if (sec === undefined) return undefined;
    let best: string | undefined;
    for (const [id, s] of beatStart) if (s <= sec + 1e-6) best = id;
    return best;
  };

  // Spline ids the film already has (a flat reply rarely brings its own).
  const splineIds = new Set<string>([
    ...base.splines.map((s) => s.id),
    ...base.scenes.flatMap((s) => s.splines.map((p) => p.id)),
    ...(Array.isArray(raw.splines) ? raw.splines.filter(isObj).map((s) => String(s.id)) : []),
  ]);
  const baseProps = new Map(base.props.map((p) => [p.id, p]));

  // ── Props ───────────────────────────────────────────────────────────────────────────────
  if (Array.isArray(raw.props)) {
    let droppedPaths = 0;
    doc.props = raw.props.filter(isObj).map((p) => {
      if (isObj(p.source) && isObj(p.placement)) return p;
      converted = true;
      const id = str(p.id) ?? "prop";
      const known = baseProps.get(id);
      const assetId = str(p.assetId) ?? str(p.catalogId);
      const source = isObj(p.source) ? p.source : known && !assetId ? known.source : { type: "catalog", assetId: assetId ?? "kit-box" };
      const pos = vec3(p.position);
      const rot = vec3(p.rotationDeg);
      const yaw = num(p.yawDeg) ?? rot?.[1] ?? 0;
      const scale = num(p.scale) && (p.scale as number) > 0 ? (p.scale as number) : 1;
      const parent = str(p.parentPropId);
      const socket = str(p.socket);
      let placement: Obj;
      if (isObj(p.placement)) placement = p.placement;
      else if (parent) placement = { mode: "surface", targetId: parent, align: socket && ALIGNS.has(socket) ? socket : "center" };
      else if (pos && Math.abs(pos[1]) <= 0.05) placement = { mode: "ground", x: pos[0], z: pos[2], yawDeg: yaw };
      else if (pos) placement = { mode: "manual", position: pos, rotationDeg: rot ?? [0, yaw, 0], scale };
      else placement = known?.placement ?? { mode: "ground", x: 0, z: 0, yawDeg: yaw };

      const splineId = str(p.splineId);
      let pathTravel: Obj | undefined = isObj(p.pathTravel) ? p.pathTravel : undefined;
      if (!pathTravel && splineId) {
        if (splineIds.has(splineId)) {
          const keys = Array.isArray(p.keyframes) ? p.keyframes.filter(isObj) : [];
          const t0 = num(p.startT) ?? num(keys[0]?.splineT) ?? 0;
          const t1 = num(p.endT) ?? num(keys[keys.length - 1]?.splineT) ?? 1;
          const first = num(keys[0]?.timeSec) ?? 0;
          const last = num(keys[keys.length - 1]?.timeSec);
          pathTravel = drop({
            splineId,
            t0: clamp(t0, 0, 1),
            t1: clamp(t1, 0, 1),
            startSec: clamp(first, 0, 180),
            durationSec: last !== undefined && last > first ? clamp(last - first, 0.5, 180) : 8,
            followOffsetM: num(p.followOffsetM) !== undefined ? clamp(p.followOffsetM as number, -80, 80) : undefined,
            alignPitch: typeof p.alignPitch === "boolean" ? p.alignPitch : undefined,
          });
        } else droppedPaths += 1;
      }

      const decals = Array.isArray(p.decals)
        ? p.decals.filter(isObj).flatMap((d) => {
            const text = clip(str(d.text), 64);
            if (!text) return [];
            const face = str(d.face);
            return [
              drop({
                text,
                subtext: clip(str(d.subtext), 64),
                position: vec3(d.position) ?? vec3(d.offset) ?? [0, 1, 0],
                rotationDeg: vec3(d.rotationDeg) ?? (face === "side" ? [0, 90, 0] : [0, 0, 0]),
                widthM: num(d.widthM) ? clamp(d.widthM as number, 0.05, 8) : undefined,
                heightM: num(d.heightM) ? clamp(d.heightM as number, 0.02, 4) : undefined,
                bgHex: hex(d.bgHex) ?? hex(d.bgColor),
                textHex: hex(d.textHex) ?? hex(d.textColor),
              }),
            ];
          })
        : undefined;

      return drop({
        id,
        source,
        placement,
        scale: placement.mode === "manual" ? undefined : scale,
        pathTravel,
        decals: decals && decals.length > 0 ? decals : undefined,
        idleMotion: p.idleMotion,
        xray: isObj(p.xray) ? p.xray : undefined,
        face: isObj(p.face) ? p.face : undefined,
      });
    });
    if (droppedPaths > 0) notes.push(`${droppedPaths} moving thing(s) named a path the film does not have; they stand still.`);
  }

  // ── Beats ───────────────────────────────────────────────────────────────────────────────
  if (rawBeats.length > 0) {
    let droppedCues = 0;
    doc.beats = rawBeats.map((b) => {
      const id = str(b.id);
      const actions = Array.isArray(b.actions)
        ? b.actions.filter(isObj).map((a) => {
            if (isObj(a.at) && str(a.clip)) return a;
            converted = true;
            const expression = str(a.expression);
            return drop({
              at: beatAt(id, num(a.atSec) ?? num(a.startSec)),
              actorId: str(a.actorId) ?? "",
              clip: str(a.clip) ?? str(a.action) ?? "idle",
              lookAtId: str(a.lookAtId),
              expression: expression && FACE_EXPRESSIONS.has(expression) ? expression : undefined,
              emote: str(a.emote),
            });
          })
        : undefined;
      const sfxCues = Array.isArray(b.sfxCues) ? b.sfxCues.filter((c) => isObj(c) && isObj(c.at) && str(c.sfxId)) : undefined;
      if (Array.isArray(b.sfx)) droppedCues += b.sfx.length;
      const out: Obj = { ...b };
      for (const k of ["startSec", "endSec", "durationSec", "text", "camera", "vfx", "sfx"]) delete out[k];
      if (!str(out.rawScript) && str(b.text)) out.rawScript = str(b.text);
      if (actions) out.actions = actions;
      if (sfxCues) out.sfxCues = sfxCues;
      return out;
    });
    if (droppedCues > 0) {
      converted = true;
      notes.push(`${droppedCues} sound cue(s) were free names, not library sounds; the studio picks sounds for each beat itself.`);
    }

    // Beats that point at acts the film does not have: the reply laid out one set.
    const actIds = new Set((Array.isArray(raw.scenes) ? raw.scenes.filter(isObj).map((s) => String(s.id)) : base.scenes.map((s) => s.id)));
    const unknownAct = rawBeats.some((b) => str(b.sceneId) && !actIds.has(str(b.sceneId)!));
    if (unknownAct && !Array.isArray(raw.scenes)) {
      doc.scenes = [];
      converted = true;
      notes.push("The reply laid the film out as one set, so its props and positions replace the film's separate acts.");
    }
  }

  // ── HUD ─────────────────────────────────────────────────────────────────────────────────
  if (Array.isArray(raw.hudTrack)) {
    doc.hudTrack = raw.hudTrack.filter(isObj).flatMap((h) => {
      if (isObj(h.at) && num(h.durationSec)) return [h];
      converted = true;
      const kind = str(h.kind);
      if (!kind || !HUD_KINDS.has(kind)) return [];
      const start = num(h.startSec) ?? 0;
      const end = num(h.endSec) ?? start + 3;
      const beatId = str(h.beatId) ?? beatOfSec(start);
      const lo = num(h.min) ?? 0;
      const hi = num(h.max) ?? 100;
      const norm = (v: number | undefined) => (v === undefined || hi === lo ? undefined : clamp((v - lo) / (hi - lo), 0, 1));
      const leftV = num(h.leftValue);
      const rightV = num(h.rightValue);
      const unit = clip(str(h.unit), 24);
      return [
        drop({
          id: str(h.id) ?? `hud-${beatId ?? "x"}`,
          at: beatAt(beatId, start),
          durationSec: clamp(end - start, 0.5, 120),
          kind,
          title: clip(str(h.title) ?? str(h.label), 64),
          subtitle: clip(str(h.subtitle), 80),
          valueStart01: kind === "gauge_meter" ? norm(num(h.fromValue) ?? num(h.value)) : kind === "versus_bar" && leftV !== undefined && rightV !== undefined ? clamp(leftV / Math.max(leftV, rightV), 0, 1) : undefined,
          valueEnd01: kind === "gauge_meter" ? norm(num(h.toValue) ?? num(h.value)) : kind === "versus_bar" && leftV !== undefined && rightV !== undefined ? clamp(rightV / Math.max(leftV, rightV), 0, 1) : undefined,
          unit,
          leftLabel: clip([str(h.leftLabel), str(h.leftDisplay)].filter(Boolean).join(" ") || undefined, 32),
          rightLabel: clip([str(h.rightLabel), str(h.rightDisplay)].filter(Boolean).join(" ") || undefined, 32),
          counterText: kind === "floating_counter" ? clip(str(h.counterText) ?? [num(h.toValue) ?? num(h.value), unit].filter((x) => x !== undefined).join(" "), 32) : undefined,
        }),
      ];
    });
  }

  // ── Camera ──────────────────────────────────────────────────────────────────────────────
  const rawCams = Array.isArray(raw.cameraTrack) ? raw.cameraTrack.filter(isObj) : [];
  const camSource: Obj[] =
    rawCams.length > 0
      ? rawCams
      : rawBeats.filter((b) => isObj(b.camera)).map((b) => ({ ...(b.camera as Obj), beatId: b.id, startSec: b.startSec }));
  if (camSource.length > 0) {
    doc.cameraTrack = camSource.flatMap((c, i) => {
      if (isObj(c.at) && isObj(c.framing)) return [c];
      converted = true;
      const position = vec3(c.position);
      const target = vec3(c.target);
      if (!position || !target) return [];
      const start = num(c.startSec);
      const beatId = str(c.beatId) ?? beatOfSec(start);
      return [
        {
          id: str(c.id) ?? `cam-${i + 1}`,
          at: beatAt(beatId, start),
          framing: { kind: "manual", position, target, fovDeg: clamp(num(c.fovDeg) ?? 38, 8, 82) },
        },
      ];
    });
  }

  for (const k of ["vfxTrack", "sfxTrack", "durationSec", "worldId", "id", "schema"]) {
    if (k in doc) {
      delete doc[k];
      if (k === "vfxTrack" || k === "sfxTrack") converted = true;
    }
  }
  if (Array.isArray(raw.vfxTrack) && raw.vfxTrack.length > 0) notes.push("Effects in vfxTrack are not part of the scene file; the studio adds effects from the story.");

  // Cast: keep who they are; their spots come from each beat.
  if (Array.isArray(raw.cast)) {
    doc.cast = raw.cast.filter(isObj).map((c) => {
      const out: Obj = { ...c };
      for (const k of ["position", "rotationDeg", "yawDeg"]) delete out[k];
      return out;
    });
  }

  return { doc, notes, converted };
}
