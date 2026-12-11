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
  if (/sit_work|write|read|inspect|think|focus|type|drive|cook|pull_lever|pour_sand/.test(low)) {
    return "focused";
  }
  if (/sigh|tired|slump|sad|exhaust|yawn/.test(low)) return "tired";
  return "neutral";
}

/**
 * Builds a head-conforming curved ellipsoid surface patch mapped to `[0..1, 0..1]` UV
 * so the 2.5D reference-style vector face hugs the character's cranium smoothly from every angle.
 */
function createCurvedFacePatchGeometry(
  rx: number,
  ry: number,
  rz: number,
  halfPhiRad = 0.68,
  halfThetaRad = 0.54,
): THREE.BufferGeometry {
  const segU = 22;
  const segV = 16;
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
 * Bold 512x512 HiDPI 2.5D reference-grade dynamic comic vector face rig mounted flush on a
 * cranium-conforming ellipsoid patch. Features big high-contrast white sclera, thick dark ink
 * contours, squash-and-stretch expressive pupils, eyelid cuts matching skin tone, teeth/tongue
 * lip-sync visemes, and animated emotion accents (sweat drop, sparkle, anger vein).
 */
export class ExpressiveFaceOverlay {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture | null;
  private readonly skinTintCss: string;
  private lastKey = "";

  constructor(options: {
    rx: number;
    ry: number;
    rz: number;
    centerOffset: [number, number, number];
    skinTintCss?: string;
    halfPhiRad?: number;
    halfThetaRad?: number;
    pool: DisposablePool;
  }) {
    this.skinTintCss = options.skinTintCss ?? "#f8c6af";
    const geo = options.pool.track(
      createCurvedFacePatchGeometry(
        options.rx,
        options.ry,
        options.rz,
        options.halfPhiRad ?? 0.68,
        options.halfThetaRad ?? 0.54,
      ),
    );

    const hasDomCanvas = typeof document !== "undefined";
    this.canvas = hasDomCanvas ? document.createElement("canvas") : null;
    if (this.canvas) {
      this.canvas.width = 512;
      this.canvas.height = 512;
    }
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;

    if (this.canvas && this.ctx) {
      this.texture = options.pool.track(new THREE.CanvasTexture(this.canvas));
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.minFilter = THREE.LinearMipmapLinearFilter;
      this.texture.magFilter = THREE.LinearFilter;
      this.texture.generateMipmaps = true;
      this.texture.anisotropy = 4;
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
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = "expressive_face_overlay_25d";
    this.mesh.position.set(
      options.centerOffset[0],
      options.centerOffset[1],
      options.centerOffset[2],
    );
    this.mesh.renderOrder = 3;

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
      input.expression === "shock" ||
      input.expression === "laugh" ||
      input.expression === "happy"
        ? 0
        : evaluateBlink01(input.timeSec, input.seed);
    const blinkQ = Math.round(blink * 4);
    const speakOpen01 =
      input.isSpeaking && input.speechRms01 > 0.025
        ? Math.min(1, 0.24 + input.speechRms01 * 0.96)
        : 0;
    const mouthQ = Math.round(speakOpen01 * 7);
    const animQ =
      input.expression === "panic_sweat" ||
      input.expression === "idea" ||
      input.expression === "angry" ||
      input.expression === "shock"
        ? Math.floor((input.timeSec * 10) % 10)
        : 0;
    const isRoundVowel = Boolean(
      input.activeWordText && /[ou]/i.test(input.activeWordText.slice(0, 3)),
    );

    const key = `${input.expression}|b${blinkQ}|m${mouthQ}|a${animQ}|r${isRoundVowel ? 1 : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 512);

    const expr = input.expression;
    const blinkScaleY = Math.max(0.1, 1 - (blinkQ / 4) * 0.9);
    const lx = 154;
    const rx = 358;
    const eyeY = 252;
    const browY = 158;
    const noseY = 314;
    const mouthY = 386;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // 1. Warm comic cheek blush for lively emotions
    if (expr === "happy" || expr === "laugh" || expr === "idea" || expr === "smug") {
      ctx.fillStyle = "rgba(244, 102, 122, 0.38)";
      ctx.beginPath();
      ctx.ellipse(92, 326, 42, 22, 0, 0, Math.PI * 2);
      ctx.ellipse(420, 326, 42, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Bold High-Contrast reference-short Eyes (large, thick-inked, readable from wide shots!)
    const drawCrispEye = (cx: number, side: -1 | 1) => {
      ctx.save();
      ctx.translate(cx, eyeY);

      if (expr === "happy" || expr === "laugh") {
        // Bold cheerful upward comic arcs (^ ^) — 1.45x thicker for wide/telephoto readability!
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 30;
        ctx.beginPath();
        ctx.arc(0, 26, 54, Math.PI * 1.14, Math.PI * 1.86);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const eyeRx = expr === "shock" || expr === "panic_sweat" ? 68 : expr === "idea" ? 60 : 56;
      const eyeRy =
        (expr === "shock" || expr === "panic_sweat" ? 76 : expr === "idea" ? 68 : 62) *
        blinkScaleY;

      // Crisp white sclera + bold 1.45x dark ink rim (crystal-clear from wide & telephoto shots!)
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#0b1120";
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (blinkScaleY > 0.32) {
        const jitterX =
          expr === "shock" || expr === "panic_sweat" ? ((animQ % 2 === 0 ? 1 : -1) * 4.5) : 0;
        const pupilR =
          expr === "shock" || expr === "panic_sweat" ? 13 : expr === "idea" ? 29 : 26;
        const pupilOffX = (expr === "smug" ? 15 : expr === "focused" ? -4 * side : 0) + jitterX;
        const pupilOffY = expr === "tired" ? 12 : expr === "idea" ? -5 : 3;
        ctx.fillStyle = "#0b1120";
        ctx.beginPath();
        ctx.arc(pupilOffX, pupilOffY, pupilR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp double catchlight gleam (anime/reference-short liveliness!)
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(
          pupilOffX + pupilR * 0.36,
          pupilOffY - pupilR * 0.36,
          expr === "idea" ? 12 : Math.max(5.5, pupilR * 0.34),
          0,
          Math.PI * 2,
        );
        ctx.fill();
        if (expr === "idea" || expr === "neutral") {
          ctx.beginPath();
          ctx.arc(pupilOffX - pupilR * 0.28, pupilOffY + pupilR * 0.32, 4.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Skin-matched upper eyelid cut for smug / tired / angry / focused
      if (expr === "smug" || expr === "tired" || expr === "angry" || expr === "focused") {
        ctx.fillStyle = this.skinTintCss;
        ctx.strokeStyle = "#0b1120";
        ctx.lineWidth = 16;
        const drop = expr === "tired" ? 8 : expr === "smug" ? -4 : expr === "angry" ? -14 : -16;
        const tilt = expr === "angry" ? side * 24 : expr === "focused" ? side * 11 : expr === "smug" ? -side * 7 : 0;
        ctx.beginPath();
        ctx.moveTo(-eyeRx - 14, -eyeRy - 16);
        ctx.lineTo(eyeRx + 14, -eyeRy - 16);
        ctx.lineTo(eyeRx + 14, drop - tilt);
        ctx.lineTo(-eyeRx - 14, drop + tilt);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-eyeRx - 6, drop + tilt);
        ctx.lineTo(eyeRx + 6, drop - tilt);
        ctx.stroke();
      }

      ctx.restore();
    };

    drawCrispEye(lx, -1);
    drawCrispEye(rx, 1);

    // 3. Subtle stylized comic nose mark (replaces colliding 3D sphere!)
    ctx.strokeStyle = "rgba(132, 72, 52, 0.56)";
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(256, noseY - 14);
    ctx.quadraticCurveTo(268, noseY + 5, 248, noseY + 15);
    ctx.stroke();

    // 4. Bold Expressive Eyebrows (1.4x bolder distant-readable ink strokes)
    ctx.strokeStyle = "#0b1120";
    ctx.lineWidth = 30;
    const drawBrow = (cx: number, side: -1 | 1) => {
      ctx.beginPath();
      if (expr === "angry") {
        ctx.moveTo(cx - side * 56, browY - 12);
        ctx.lineTo(cx + side * 52, browY + 34);
      } else if (expr === "shock" || expr === "idea") {
        ctx.arc(cx, browY + 14, 52, Math.PI * 1.15, Math.PI * 1.85);
      } else if (expr === "panic_sweat") {
        ctx.moveTo(cx - side * 52, browY + 24);
        ctx.quadraticCurveTo(cx, browY - 26, cx + side * 48, browY - 16);
      } else if (expr === "smug") {
        if (side === 1) {
          ctx.arc(cx, browY + 10, 48, Math.PI * 1.15, Math.PI * 1.85);
        } else {
          ctx.moveTo(cx - 48, browY + 18);
          ctx.lineTo(cx + 48, browY + 10);
        }
      } else if (expr === "focused") {
        ctx.moveTo(cx - side * 52, browY - 2);
        ctx.lineTo(cx + side * 48, browY + 16);
      } else if (expr === "tired") {
        ctx.moveTo(cx - side * 52, browY + 22);
        ctx.lineTo(cx + side * 46, browY + 2);
      } else {
        ctx.moveTo(cx - 46, browY + 8);
        ctx.quadraticCurveTo(cx, browY - 18, cx + 46, browY + 8);
      }
      ctx.stroke();
    };
    drawBrow(lx, -1);
    drawBrow(rx, 1);

    // 5. Bold Expressive Mouth + Real-Time Audio Visemes (1.4x bolder comic ink rim!)
    ctx.strokeStyle = "#0b1120";
    ctx.lineWidth = 22;
    const openAmt = mouthQ / 7;

    if (openAmt > 0.14) {
      const mw = isRoundVowel ? 32 + openAmt * 22 : 48 + openAmt * 30;
      const mh = 18 + openAmt * 40;
      ctx.fillStyle = "#5c1420";
      ctx.beginPath();
      ctx.ellipse(256, mouthY + mh * 0.15, mw, mh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White upper teeth strip
      if (!isRoundVowel && openAmt > 0.28) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.rect(256 - mw * 0.65, mouthY + mh * 0.15 - mh + 6, mw * 1.3, Math.min(18, mh * 0.44));
        ctx.fill();
      }
      // Warm coral tongue peek at bottom
      ctx.fillStyle = "#f47280";
      ctx.beginPath();
      ctx.ellipse(256, mouthY + mh * 0.62, mw * 0.56, Math.max(7, mh * 0.34), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === "laugh") {
      // Big beaming reference-short D-laugh mouth
      ctx.fillStyle = "#5c1420";
      ctx.beginPath();
      ctx.moveTo(190, mouthY - 12);
      ctx.lineTo(322, mouthY - 12);
      ctx.quadraticCurveTo(322, mouthY + 56, 256, mouthY + 56);
      ctx.quadraticCurveTo(190, mouthY + 56, 190, mouthY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(198, mouthY - 9, 116, 16);
      ctx.fillStyle = "#f47280";
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 34, 34, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(190, mouthY - 12);
      ctx.lineTo(322, mouthY - 12);
      ctx.quadraticCurveTo(322, mouthY + 56, 256, mouthY + 56);
      ctx.quadraticCurveTo(190, mouthY + 56, 190, mouthY - 12);
      ctx.closePath();
      ctx.stroke();
    } else if (expr === "happy") {
      ctx.beginPath();
      ctx.moveTo(198, mouthY - 8);
      ctx.quadraticCurveTo(256, mouthY + 44, 314, mouthY - 8);
      ctx.stroke();
    } else if (expr === "shock") {
      // Big surprised "O" mouth
      ctx.fillStyle = "#5c1420";
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 12, 34, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (expr === "panic_sweat") {
      // Squiggly comic panic mouth
      ctx.beginPath();
      ctx.moveTo(198, mouthY + 14);
      ctx.bezierCurveTo(220, mouthY - 12, 238, mouthY + 26, 256, mouthY + 6);
      ctx.bezierCurveTo(274, mouthY - 14, 292, mouthY + 24, 314, mouthY + 4);
      ctx.stroke();
    } else if (expr === "angry") {
      // Gritted white comic teeth box!
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(198, mouthY - 10, 116, 36, 12);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(202, mouthY + 8);
      ctx.lineTo(310, mouthY + 8);
      ctx.moveTo(234, mouthY - 8);
      ctx.lineTo(234, mouthY + 24);
      ctx.moveTo(278, mouthY - 8);
      ctx.lineTo(278, mouthY + 24);
      ctx.stroke();
    } else if (expr === "smug") {
      // Confident cocky half-smirk
      ctx.beginPath();
      ctx.moveTo(204, mouthY + 6);
      ctx.quadraticCurveTo(270, mouthY + 24, 322, mouthY - 22);
      ctx.stroke();
    } else if (expr === "tired") {
      ctx.beginPath();
      ctx.moveTo(214, mouthY + 14);
      ctx.quadraticCurveTo(256, mouthY - 6, 298, mouthY + 14);
      ctx.stroke();
    } else if (expr === "focused") {
      ctx.beginPath();
      ctx.moveTo(216, mouthY + 4);
      ctx.lineTo(296, mouthY + 4);
      ctx.stroke();
    } else {
      // Clean friendly warm neutral/idea smile
      ctx.beginPath();
      ctx.moveTo(206, mouthY - 2);
      ctx.quadraticCurveTo(256, mouthY + 34, 306, mouthY - 2);
      ctx.stroke();
    }

    // 6. Bold Animated Comic Emotion Props (Cyan Sweat Drop, Gold Idea Sparkle, Red Anger Cross-Vein)
    if (expr === "panic_sweat") {
      const dropY = 128 + (animQ / 9) * 38;
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#0b1120";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(432, dropY - 34);
      ctx.quadraticCurveTo(462, dropY + 10, 432, dropY + 30);
      ctx.quadraticCurveTo(402, dropY + 10, 432, dropY - 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(424, dropY + 4, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === "idea") {
      const pulse = 1 + Math.sin((animQ / 10) * Math.PI * 2) * 0.2;
      ctx.save();
      ctx.translate(432, 118);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = "#0b1120";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(9, -9);
      ctx.lineTo(30, 0);
      ctx.lineTo(9, 9);
      ctx.lineTo(0, 30);
      ctx.lineTo(-9, 9);
      ctx.lineTo(-30, 0);
      ctx.lineTo(-9, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (expr === "angry") {
      const pulse = 1 + (animQ % 2 === 0 ? 0.12 : -0.06);
      ctx.save();
      ctx.translate(426, 122);
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 10;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(sx * 24, sy * 6);
        ctx.quadraticCurveTo(sx * 8, sy * 8, sx * 6, sy * 24);
        ctx.stroke();
      }
      ctx.restore();
    }

    this.texture.needsUpdate = true;
  }
}
