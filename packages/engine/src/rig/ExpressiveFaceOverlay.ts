import type { FaceExpression } from "@mehan-studio/schema";
import * as THREE from "three";
import { evaluateBlink01 } from "../math/AnimationDirectorKinematics.js";
import type { DisposablePool } from "../math/DeterministicRng.js";

export interface ExpressiveFaceUpdateInput {
  expression: FaceExpression;
  timeSec: number;
  seed: number;
  isSpeaking: boolean;
  speechRms01: number;
  activeWordText?: string;
}

/**
 * Infers a vivid default `FaceExpression` from an acting clip name when the beat
 * does not specify an explicit `expression` override.
 */
export function inferExpressionFromClip(clipId: string): FaceExpression {
  const low = clipId.toLowerCase();
  if (/shock|gasp|startle|panic/.test(low)) return "shock";
  if (/laugh|chuckle|giggle/.test(low)) return "laugh";
  if (/celebrate|cheer|wave|gangnam|dance|clap|victory/.test(low)) return "happy";
  if (/angry|scold|argue|rage|yell|shout|frustrat/.test(low)) return "angry";
  if (/confused|scratch|nervous|sweat|worried|step_back|sneak/.test(low)) return "panic_sweat";
  if (/idea|eureka|point_up|aha/.test(low)) return "idea";
  if (/smug|proud|arms_crossed|confident|dramatic_turn/.test(low)) return "smug";
  if (/sit_work|write|read|inspect|think|focus|type|drive|cook/.test(low)) return "focused";
  if (/sigh|tired|slump|sad|exhaust|yawn/.test(low)) return "tired";
  return "neutral";
}

/**
 * Builds a head-conforming curved ellipsoid surface patch mapped to `[0..1, 0..1]` UV
 * so the 2.5D SegmentZero-style vector face hugs the character's cranium smoothly from every angle.
 */
function createCurvedFacePatchGeometry(
  rx: number,
  ry: number,
  rz: number,
  halfPhiRad = 0.72,
  halfThetaRad = 0.56,
): THREE.BufferGeometry {
  const segU = 18;
  const segV = 14;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv += 1) {
    const v = iv / segV; // 0 = bottom, 1 = top
    const elev = (v - 0.5) * 2 * halfThetaRad;
    const cosE = Math.cos(elev);
    const sinE = Math.sin(elev);

    for (let iu = 0; iu <= segU; iu += 1) {
      const u = iu / segU; // 0 = left (-X), 1 = right (+X)
      const az = (u - 0.5) * 2 * halfPhiRad;
      const sinA = Math.sin(az);
      const cosA = Math.cos(az);

      const x = rx * cosE * sinA;
      const y = ry * sinE;
      const z = rz * cosE * cosA;
      positions.push(x, y, z);

      const nx = x / (rx * rx);
      const ny = y / (ry * ry);
      const nz = z / (rz * rz);
      const len = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / len, ny / len, nz / len);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Crisp 2.5D SegmentZero-grade dynamic vector face rig (256x256 transparent CanvasTexture)
 * mounted on a curved cranium-hugging patch. Redraws ONLY when quantized expression/blink/mouth
 * state changes, keeping 60fps real-time playback and MP4 export ultra-fast.
 */
export class ExpressiveFaceOverlay {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture | null;
  private lastKey = "";

  constructor(options: {
    rx: number;
    ry: number;
    rz: number;
    centerOffset: [number, number, number];
    pool: DisposablePool;
  }) {
    const geo = options.pool.track(
      createCurvedFacePatchGeometry(options.rx, options.ry, options.rz),
    );

    const hasDomCanvas = typeof document !== "undefined";
    this.canvas = hasDomCanvas ? document.createElement("canvas") : null;
    if (this.canvas) {
      this.canvas.width = 256;
      this.canvas.height = 256;
    }
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;

    if (this.canvas && this.ctx) {
      this.texture = options.pool.track(new THREE.CanvasTexture(this.canvas));
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.minFilter = THREE.LinearFilter;
      this.texture.magFilter = THREE.LinearFilter;
    } else {
      this.texture = null;
    }

    const mat = options.pool.track(
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = "expressive_face_overlay_25d";
    this.mesh.position.set(
      options.centerOffset[0],
      options.centerOffset[1],
      options.centerOffset[2],
    );
    this.mesh.renderOrder = 2;

    this.update({
      expression: "neutral",
      timeSec: 0,
      seed: 1,
      isSpeaking: false,
      speechRms01: 0,
    });
  }

  update(input: ExpressiveFaceUpdateInput): void {
    if (!this.ctx || !this.texture) return;

    const blink =
      input.expression === "shock" || input.expression === "laugh"
        ? 0
        : evaluateBlink01(input.timeSec, input.seed);
    const blinkQ = Math.round(blink * 4);
    const speakOpen01 =
      input.isSpeaking && input.speechRms01 > 0.03
        ? Math.min(1, 0.2 + input.speechRms01 * 0.95)
        : 0;
    const mouthQ = Math.round(speakOpen01 * 6);
    const sweatQ =
      input.expression === "panic_sweat" || input.expression === "idea"
        ? Math.floor((input.timeSec * 8) % 8)
        : 0;
    const isRoundVowel = Boolean(
      input.activeWordText && /[ou]/i.test(input.activeWordText.slice(0, 3)),
    );

    const key = `${input.expression}|b${blinkQ}|m${mouthQ}|s${sweatQ}|r${isRoundVowel ? 1 : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 256, 256);

    const expr = input.expression;
    const blinkScaleY = Math.max(0.12, 1 - (blinkQ / 4) * 0.88);
    const lx = 90;
    const rx = 166;
    const eyeY = 114;
    const browY = 82;
    const mouthY = 178;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // 1. Subtle rosy cheek blush for happy/laugh/idea/smug expressions
    if (expr === "happy" || expr === "laugh" || expr === "idea") {
      ctx.fillStyle = "rgba(244, 114, 130, 0.28)";
      ctx.beginPath();
      ctx.ellipse(64, 146, 17, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(192, 146, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Eyes (SegmentZero high-contrast white sclera + bold dark ink outline + expressive pupils)
    const drawCrispEye = (cx: number, side: -1 | 1) => {
      ctx.save();
      ctx.translate(cx, eyeY);

      if (expr === "happy" || expr === "laugh") {
        // Joyful upward curved eye arcs (^ ^)
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.arc(0, 8, 17, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const eyeRx = expr === "shock" || expr === "panic_sweat" ? 24 : 18;
      const eyeRy = (expr === "shock" || expr === "panic_sweat" ? 26 : 21) * blinkScaleY;

      // Crisp white sclera + dark ink rim
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (blinkScaleY > 0.35) {
        const pupilR = expr === "shock" || expr === "panic_sweat" ? 5.2 : 9.5;
        const pupilOffX = expr === "smug" ? 5 : 0;
        const pupilOffY = expr === "tired" ? 4 : expr === "idea" ? -2 : 0;
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(pupilOffX, pupilOffY, pupilR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp white catchlight gleam
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(pupilOffX + 3.2, pupilOffY - 3.2, expr === "idea" ? 4.2 : 3.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Upper eyelid cut for smug / tired / angry / focused
      if (expr === "smug" || expr === "tired" || expr === "angry" || expr === "focused") {
        ctx.fillStyle = "#f2c6a0";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 5.5;
        const drop = expr === "tired" ? 2 : expr === "smug" ? -2 : -5;
        const tilt = expr === "angry" ? side * 8 : expr === "focused" ? side * 4 : 0;
        ctx.beginPath();
        ctx.moveTo(-eyeRx - 3, -eyeRy - 5);
        ctx.lineTo(eyeRx + 3, -eyeRy - 5);
        ctx.lineTo(eyeRx + 3, drop - tilt);
        ctx.lineTo(-eyeRx - 3, drop + tilt);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-eyeRx - 2, drop + tilt);
        ctx.lineTo(eyeRx + 2, drop - tilt);
        ctx.stroke();
      }

      ctx.restore();
    };

    drawCrispEye(lx, -1);
    drawCrispEye(rx, 1);

    // 3. Expressive Eyebrows
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 7.5;
    const drawBrow = (cx: number, side: -1 | 1) => {
      ctx.beginPath();
      if (expr === "angry") {
        ctx.moveTo(cx - side * 22, browY - 6);
        ctx.lineTo(cx + side * 20, browY + 12);
      } else if (expr === "shock" || expr === "idea") {
        ctx.arc(cx, browY + 4, 20, Math.PI * 1.15, Math.PI * 1.85);
      } else if (expr === "panic_sweat") {
        ctx.moveTo(cx - side * 20, browY + 8);
        ctx.quadraticCurveTo(cx, browY - 12, cx + side * 18, browY - 8);
      } else if (expr === "smug") {
        if (side === 1) {
          ctx.arc(cx, browY + 6, 18, Math.PI * 1.18, Math.PI * 1.84);
        } else {
          ctx.moveTo(cx - 18, browY + 4);
          ctx.lineTo(cx + 18, browY + 2);
        }
      } else if (expr === "focused") {
        ctx.moveTo(cx - side * 20, browY - 2);
        ctx.lineTo(cx + side * 18, browY + 5);
      } else if (expr === "tired") {
        ctx.moveTo(cx - side * 20, browY + 8);
        ctx.lineTo(cx + side * 18, browY + 1);
      } else {
        ctx.quadraticCurveTo(cx, browY - 8, cx + 18, browY + 1);
        ctx.moveTo(cx - 18, browY + 1);
        ctx.quadraticCurveTo(cx, browY - 9, cx + 18, browY + 1);
      }
      ctx.stroke();
    };
    drawBrow(lx, -1);
    drawBrow(rx, 1);

    // 4. Mouth (expressive idle pose + real-time audio viseme mouth opening when speaking!)
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 6.2;
    const openAmt = mouthQ / 6;

    if (openAmt > 0.14) {
      // Speaking viseme mouth (warm dark interior + tongue + teeth rim)
      const mw = isRoundVowel ? 14 + openAmt * 10 : 22 + openAmt * 14;
      const mh = 8 + openAmt * 18;
      ctx.fillStyle = "#5c1d24";
      ctx.beginPath();
      ctx.ellipse(128, mouthY, mw, mh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle upper white teeth strip when speaking openly
      if (mh > 13 && !isRoundVowel) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.roundRect(128 - mw * 0.65, mouthY - mh * 0.85, mw * 1.3, 6.5, 3);
        ctx.fill();
      }
      // Subtle coral tongue
      ctx.fillStyle = "#f47282";
      ctx.beginPath();
      ctx.ellipse(128, mouthY + mh * 0.45, mw * 0.55, Math.max(4, mh * 0.32), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === "laugh" || expr === "happy") {
      // Big joyful D-smile
      ctx.fillStyle = "#5c1d24";
      ctx.beginPath();
      ctx.moveTo(98, mouthY - 6);
      ctx.lineTo(158, mouthY - 6);
      ctx.quadraticCurveTo(158, mouthY + 26, 128, mouthY + 26);
      ctx.quadraticCurveTo(98, mouthY + 26, 98, mouthY - 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f47282";
      ctx.beginPath();
      ctx.ellipse(128, mouthY + 15, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === "shock") {
      ctx.fillStyle = "#5c1d24";
      ctx.beginPath();
      ctx.ellipse(128, mouthY + 4, 15, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (expr === "panic_sweat") {
      // Classic SegmentZero wavy nervous mouth
      ctx.beginPath();
      ctx.moveTo(96, mouthY + 4);
      ctx.quadraticCurveTo(106, mouthY - 8, 114, mouthY + 4);
      ctx.quadraticCurveTo(122, mouthY + 14, 128, mouthY + 2);
      ctx.quadraticCurveTo(136, mouthY - 8, 144, mouthY + 4);
      ctx.quadraticCurveTo(152, mouthY + 12, 160, mouthY + 2);
      ctx.stroke();
    } else if (expr === "angry") {
      // Gritted shouting teeth rectangle
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(102, mouthY - 8, 52, 20, 7);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(104, mouthY + 2);
      ctx.lineTo(152, mouthY + 2);
      ctx.stroke();
    } else if (expr === "smug") {
      ctx.beginPath();
      ctx.moveTo(106, mouthY + 3);
      ctx.quadraticCurveTo(132, mouthY + 10, 154, mouthY - 7);
      ctx.stroke();
    } else if (expr === "tired") {
      ctx.beginPath();
      ctx.moveTo(108, mouthY + 6);
      ctx.quadraticCurveTo(128, mouthY - 3, 148, mouthY + 6);
      ctx.stroke();
    } else if (expr === "focused") {
      ctx.beginPath();
      ctx.moveTo(110, mouthY + 2);
      ctx.lineTo(146, mouthY + 2);
      ctx.stroke();
    } else {
      // Warm friendly neutral/idea smile
      ctx.beginPath();
      ctx.moveTo(104, mouthY - 1);
      ctx.quadraticCurveTo(128, mouthY + 16, 152, mouthY - 1);
      ctx.stroke();
    }

    // 5. Animated Comic Emotion Accents (Cyan Sweat Drop on panic_sweat, Gold Sparkle on idea)
    if (expr === "panic_sweat") {
      const dropY = 66 + (sweatQ / 7) * 16;
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(214, dropY - 16);
      ctx.quadraticCurveTo(228, dropY + 4, 214, dropY + 14);
      ctx.quadraticCurveTo(200, dropY + 4, 214, dropY - 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (expr === "idea") {
      const pulse = 1 + Math.sin((sweatQ / 8) * Math.PI * 2) * 0.16;
      ctx.save();
      ctx.translate(212, 62);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(4, -4);
      ctx.lineTo(14, 0);
      ctx.lineTo(4, 4);
      ctx.lineTo(0, 14);
      ctx.lineTo(-4, 4);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    this.texture.needsUpdate = true;
  }
}
