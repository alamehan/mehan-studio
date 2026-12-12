import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

/**
 * Faces on objects (a talking clock, a shy lock, a cheerful blood cell): big cartoon eyes with
 * pupils and brows, and a mouth that opens with the voice while the object's character speaks.
 * Blinks and glances are closed-form in time.
 */
export type ObjectFaceExpression = "happy" | "neutral" | "surprised" | "worried" | "sleepy";

export interface ObjectFaceState {
  timeSec: number;
  speaking: boolean;
  /** Voice loudness 0..1 while speaking. */
  rms01: number;
  expression: ObjectFaceExpression;
}

/** How open the mouth is (0 closed .. 1 wide) and the eyelid (0 open .. 1 shut). */
export function objectFaceShapeAt(state: ObjectFaceState, seed: number): { mouthOpen: number; lid: number; smile: number } {
  const t = state.timeSec;
  const period = 3.4 + (seed % 5) * 0.37;
  const ph = (t + seed * 0.13) % period;
  const blink = ph < 0.14 ? Math.sin((ph / 0.14) * Math.PI) : 0;
  const baseLid = state.expression === "sleepy" ? 0.55 : state.expression === "surprised" ? 0 : 0.05;
  const speakOpen = state.speaking ? 0.18 + Math.min(1, state.rms01) * 0.82 : 0;
  const restOpen = state.expression === "surprised" ? 0.55 : 0;
  const smile = state.expression === "happy" ? 1 : state.expression === "worried" ? -0.7 : state.expression === "sleepy" ? 0.2 : 0.35;
  return { mouthOpen: Math.max(speakOpen, restOpen), lid: Math.min(1, baseLid + blink * (1 - baseLid)), smile };
}

export class ObjectFace {
  readonly root = new THREE.Group();
  private readonly lids: THREE.Mesh[] = [];
  private readonly pupils: THREE.Mesh[] = [];
  private readonly brows: THREE.Mesh[] = [];
  private readonly mouth: THREE.Mesh;
  private readonly smileArc: THREE.Mesh;
  private readonly seed: number;

  /**
   * `width` and `height` of the object's face side (metres); the face sits on its +z side,
   * `depthZ` in front of the object's centre, `centreY` up.
   */
  constructor(opts: { pool: DisposablePool; width: number; height: number; depthZ: number; centreY: number; seed: number }) {
    const { pool } = opts;
    this.seed = opts.seed;
    this.root.name = "object-face";
    const size = Math.max(0.12, Math.min(opts.width, opts.height) * 0.62);
    this.root.position.set(0, opts.centreY, opts.depthZ + 0.004);
    this.root.scale.setScalar(size);
    const white = pool.track(new THREE.MeshToonMaterial({ color: 0xfdfcf8 }));
    const black = pool.track(new THREE.MeshBasicMaterial({ color: 0x16161c }));
    const lidMat = pool.track(new THREE.MeshToonMaterial({ color: 0x2a2a33 }));
    const mouthMat = pool.track(new THREE.MeshBasicMaterial({ color: 0x5a1a22 }));
    const eyeGeo = pool.track(new THREE.SphereGeometry(0.5, 20, 14));
    const pupilGeo = pool.track(new THREE.SphereGeometry(0.5, 14, 10));
    const glintGeo = pool.track(new THREE.SphereGeometry(0.5, 8, 6));
    const browGeo = pool.track(new THREE.BoxGeometry(1, 1, 1));
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, white);
      eye.scale.set(0.3, 0.38, 0.14);
      eye.position.set(sx * 0.2, 0.12, 0);
      const pupil = new THREE.Mesh(pupilGeo, black);
      pupil.scale.set(0.14, 0.17, 0.06);
      pupil.position.set(sx * 0.2, 0.1, 0.06);
      const glint = new THREE.Mesh(glintGeo, white);
      glint.scale.setScalar(0.045);
      glint.position.set(0.03, 0.05, 0.03);
      pupil.add(glint);
      glint.scale.divide(pupil.scale);
      glint.position.divide(pupil.scale);
      // The eyelid: an eye-shaped cap that grows down from the top of the eye.
      const lid = new THREE.Mesh(eyeGeo, lidMat);
      lid.scale.set(0.315, 0.39, 0.21);
      lid.position.set(sx * 0.2, 0.12, 0.004);
      const brow = new THREE.Mesh(browGeo, black);
      brow.scale.set(0.22, 0.04, 0.03);
      brow.position.set(sx * 0.2, 0.37, 0.03);
      this.root.add(eye, pupil, lid, brow);
      this.lids.push(lid);
      this.pupils.push(pupil);
      this.brows.push(brow);
    }
    // The open mouth: a dark rounded disc that grows with the voice.
    this.mouth = new THREE.Mesh(pool.track(new THREE.CircleGeometry(0.5, 24)), mouthMat);
    this.mouth.position.set(0, -0.2, 0.02);
    // The closed mouth: a smile (or frown) line.
    this.smileArc = new THREE.Mesh(pool.track(new THREE.TorusGeometry(0.15, 0.022, 6, 20, Math.PI * 0.8)), black);
    this.smileArc.position.set(0, -0.12, 0.02);
    this.root.add(this.mouth, this.smileArc);
  }

  evaluate(state: ObjectFaceState): void {
    const shape = objectFaceShapeAt(state, this.seed);
    const t = state.timeSec;
    // Lids come down from the top of the eye (eye: centre y 0.12, height 0.38).
    for (const lid of this.lids) {
      const h = 0.38 * shape.lid;
      lid.scale.y = Math.max(0.001, h);
      lid.position.y = 0.12 + 0.19 - h / 2;
      lid.visible = shape.lid > 0.02;
    }
    const glance = Math.sin(t * 0.37 + this.seed) * 0.04;
    for (const p of this.pupils) p.position.x = Math.sign(p.position.x || 1) * 0.2 + glance;
    const browTilt = state.expression === "worried" ? 0.35 : state.expression === "surprised" ? 0 : state.expression === "sleepy" ? -0.1 : 0.08;
    const browLift = state.expression === "surprised" ? 0.06 : 0;
    this.brows.forEach((b, i) => {
      b.rotation.z = (i === 0 ? -1 : 1) * browTilt;
      b.position.y = 0.37 + browLift;
    });
    const open = shape.mouthOpen;
    this.mouth.visible = open > 0.04;
    this.mouth.scale.set(0.2 + open * 0.08, 0.05 + open * 0.26, 1);
    this.smileArc.visible = !this.mouth.visible;
    // Smile: the arc's opening points up; a frown flips it.
    this.smileArc.rotation.z = shape.smile >= 0 ? Math.PI + Math.PI * 0.1 : Math.PI * 0.1;
    this.smileArc.position.y = shape.smile >= 0 ? -0.08 : -0.2;
    this.smileArc.scale.setScalar(0.7 + Math.abs(shape.smile) * 0.35);
  }
}

/** Symbols that pop up over a character's head. */
export type EmoteKind = "exclaim" | "question" | "idea" | "love" | "angry" | "sweat" | "sparkle" | "music" | "sleep";

const EMOTE_TEXT: Record<EmoteKind, { glyph: string; color: string }> = {
  exclaim: { glyph: "!", color: "#e53935" },
  question: { glyph: "?", color: "#1e88e5" },
  idea: { glyph: "💡", color: "#f9a825" },
  love: { glyph: "♥", color: "#e91e63" },
  angry: { glyph: "#", color: "#d32f2f" },
  sweat: { glyph: "💧", color: "#29b6f6" },
  sparkle: { glyph: "✦", color: "#fbc02d" },
  music: { glyph: "♪", color: "#7e57c2" },
  sleep: { glyph: "z", color: "#5c6bc0" },
};

/** Scale and opacity of an emote `localSec` after it pops (0 when gone). */
export function emoteEnvelopeAt(localSec: number, holdSec = 1.6): { scale: number; opacity: number; rise: number } {
  if (localSec < 0 || localSec > holdSec + 0.35) return { scale: 0, opacity: 0, rise: 0 };
  const pop = localSec < 0.22 ? Math.sin((localSec / 0.22) * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) : 1;
  const overshoot = localSec < 0.4 ? 1 + Math.sin(Math.min(1, localSec / 0.4) * Math.PI) * 0.18 : 1;
  const fade = localSec > holdSec ? 1 - (localSec - holdSec) / 0.35 : 1;
  return { scale: pop * overshoot, opacity: Math.max(0, fade), rise: localSec * 0.08 };
}

function drawEmote(kind: EmoteKind): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return c;
  const { glyph, color } = EMOTE_TEXT[kind];
  // A white bubble with an ink rim and a small tail, the symbol inside.
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#161b26";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 58, 44, 0, Math.PI * 2);
  g.moveTo(52, 98);
  g.lineTo(64, 120);
  g.lineTo(74, 98);
  g.fill();
  g.stroke();
  g.fillStyle = "#ffffff";
  g.fillRect(54, 92, 18, 8);
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `bold ${glyph.length > 1 ? 50 : 64}px "Bricolage Grotesque", "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  g.fillText(glyph, 64, 61);
  return c;
}

/** One bubble per actor, reused; textures are drawn once per kind. */
export class EmoteBubbles {
  readonly root = new THREE.Group();
  private readonly textures = new Map<EmoteKind, THREE.Texture | null>();
  private readonly sprites = new Map<string, THREE.Sprite>();

  constructor(private readonly pool: DisposablePool) {
    this.root.name = "emote-bubbles";
  }

  private texture(kind: EmoteKind): THREE.Texture | null {
    if (!this.textures.has(kind)) {
      const canvas = drawEmote(kind);
      const tex = canvas ? this.pool.track(new THREE.CanvasTexture(canvas)) : null;
      if (tex) tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(kind, tex);
    }
    return this.textures.get(kind) ?? null;
  }

  /** Hide every bubble (call before showing this frame's). */
  beginFrame(): void {
    for (const s of this.sprites.values()) s.visible = false;
  }

  show(actorId: string, kind: EmoteKind, localSec: number, headTop: THREE.Vector3, height: number): void {
    const env = emoteEnvelopeAt(localSec);
    if (env.opacity <= 0 || env.scale <= 0) return;
    let sprite = this.sprites.get(actorId);
    if (!sprite) {
      sprite = new THREE.Sprite(this.pool.track(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: true })));
      sprite.renderOrder = 20;
      this.sprites.set(actorId, sprite);
      this.root.add(sprite);
    }
    const tex = this.texture(kind);
    if (!tex) return;
    const mat = sprite.material;
    if (mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    mat.opacity = env.opacity;
    const s = Math.max(0.28, height * 0.3) * env.scale;
    sprite.scale.set(s, s, 1);
    sprite.position.set(headTop.x + height * 0.12, headTop.y + s * 0.55 + env.rise, headTop.z);
    sprite.visible = true;
  }
}
