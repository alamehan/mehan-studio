/**
 * Cinematic layers drawn on the HUD canvas, over the picture and under the captions: the frame
 * of a point-of-view shot (binoculars, a keyhole, a rifle scope, a camera viewfinder) and the
 * effects of a cut (a white flash, a time jump with a spinning clock).
 */

export type CameraMaskKind = "binocular" | "keyhole" | "scope" | "viewfinder";
export type CutTransitionState = { kind: "whip" | "flash" | "match" | "time"; progress01: number };

const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** Black outside a shape (even-odd fill), with a soft inner edge. */
function fillOutside(ctx: CanvasRenderingContext2D, w: number, h: number, shape: (c: CanvasRenderingContext2D) => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  shape(ctx);
  ctx.fillStyle = "rgb(6, 7, 10)";
  ctx.fill("evenodd");
  ctx.restore();
}

export function drawCameraMask(ctx: CanvasRenderingContext2D, w: number, h: number, kind: CameraMaskKind, timeSec: number): void {
  const m = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;
  if (kind === "binocular") {
    const r = m * 0.36;
    const dx = r * 0.78;
    fillOutside(ctx, w, h, (c) => {
      c.moveTo(cx - dx + r, cy);
      c.arc(cx - dx, cy, r, 0, Math.PI * 2);
      c.moveTo(cx + dx + r, cy);
      c.arc(cx + dx, cy, r, 0, Math.PI * 2);
    });
    // Soft lens edge.
    for (const ox of [-dx, dx]) {
      const g = ctx.createRadialGradient(cx + ox, cy, r * 0.82, cx + ox, cy, r);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (kind === "keyhole") {
    const r = m * 0.2;
    const top = cy - r * 0.6;
    fillOutside(ctx, w, h, (c) => {
      c.moveTo(cx + r, top);
      c.arc(cx, top, r, 0, Math.PI * 2);
      c.moveTo(cx - r * 0.42, top + r * 0.6);
      c.lineTo(cx - r * 0.9, top + r * 3.1);
      c.lineTo(cx + r * 0.9, top + r * 3.1);
      c.lineTo(cx + r * 0.42, top + r * 0.6);
      c.closePath();
    });
    return;
  }
  if (kind === "scope") {
    const r = m * 0.42;
    fillOutside(ctx, w, h, (c) => {
      c.moveTo(cx + r, cy);
      c.arc(cx, cy, r, 0, Math.PI * 2);
    });
    ctx.save();
    ctx.strokeStyle = "rgba(10, 12, 14, 0.85)";
    ctx.lineWidth = Math.max(1.5, m * 0.004);
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx - r * 0.08, cy);
    ctx.moveTo(cx + r * 0.08, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy - r * 0.08);
    ctx.moveTo(cx, cy + r * 0.08);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();
    ctx.fillStyle = "rgba(10, 12, 14, 0.85)";
    for (let i = 1; i <= 4; i += 1) {
      for (const [x, y] of [
        [cx - i * r * 0.17, cy],
        [cx + i * r * 0.17, cy],
        [cx, cy + i * r * 0.17],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.5, m * 0.004), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }
  // Viewfinder: corner brackets, a centre cross and a blinking REC.
  const pad = m * 0.07;
  const len = m * 0.09;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(2, m * 0.005);
  ctx.beginPath();
  for (const [x, y, sx, sy] of [
    [pad, pad, 1, 1],
    [w - pad, pad, -1, 1],
    [pad, h - pad, 1, -1],
    [w - pad, h - pad, -1, -1],
  ] as const) {
    ctx.moveTo(x, y + sy * len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * len, y);
  }
  ctx.moveTo(cx - m * 0.03, cy);
  ctx.lineTo(cx + m * 0.03, cy);
  ctx.moveTo(cx, cy - m * 0.03);
  ctx.lineTo(cx, cy + m * 0.03);
  ctx.stroke();
  if (Math.floor(timeSec * 1.6) % 2 === 0) {
    ctx.fillStyle = "#ff3b30";
    ctx.beginPath();
    ctx.arc(pad + m * 0.03, pad + len + m * 0.05, m * 0.014, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `700 ${Math.round(m * 0.032)}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText("REC", pad + m * 0.055, pad + len + m * 0.05);
  ctx.restore();
}

/** True when the cut effect draws anything at this moment. */
export function cutTransitionVisible(t: CutTransitionState | undefined): t is CutTransitionState {
  return t !== undefined && (t.kind === "flash" || t.kind === "time") && t.progress01 > 0 && t.progress01 < 1;
}

export function drawCutTransition(ctx: CanvasRenderingContext2D, w: number, h: number, t: CutTransitionState): void {
  const p = Math.max(0, Math.min(1, t.progress01));
  if (t.kind === "flash") {
    // Peaks right after the cut (the window opens 0.05 s before it), then fades.
    const peak = 0.14;
    const a = p < peak ? p / peak : (1 - (p - peak) / (1 - peak)) ** 1.6;
    ctx.save();
    ctx.fillStyle = `rgba(255, 252, 244, ${(a * 0.82).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }
  if (t.kind !== "time") return;
  // Time jump: a darkened frame with a clock whose hands race forward, fading in and out.
  const a = p < 0.2 ? smooth(p / 0.2) : p > 0.75 ? 1 - smooth((p - 0.75) / 0.25) : 1;
  const m = Math.min(w, h);
  const cx = w / 2;
  const cy = h * 0.42;
  const r = m * 0.16;
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, Math.max(w, h) * 0.75);
  g.addColorStop(0, "rgba(10,12,20,0.18)");
  g.addColorStop(1, "rgba(10,12,20,0.62)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(250, 246, 236, 0.95)";
  ctx.strokeStyle = "rgba(30, 32, 40, 0.95)";
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineCap = "round";
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2;
    ctx.lineWidth = r * (i % 3 === 0 ? 0.06 : 0.03);
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(ang) * r * 0.8, cy - Math.cos(ang) * r * 0.8);
    ctx.lineTo(cx + Math.sin(ang) * r * 0.92, cy - Math.cos(ang) * r * 0.92);
    ctx.stroke();
  }
  const turns = smooth(p) * 6;
  for (const [len, rate, width] of [
    [0.72, 1, 0.05],
    [0.5, 1 / 12, 0.08],
  ] as const) {
    const ang = turns * rate * Math.PI * 2;
    ctx.lineWidth = r * width;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(ang) * r * len, cy - Math.cos(ang) * r * len);
    ctx.stroke();
  }
  ctx.restore();
}

/** Cache key part for the cinematic layers (redraw only when they change). */
export function cinematicHudKey(mask: CameraMaskKind | undefined, cut: CutTransitionState | undefined, timeSec: number): string {
  const maskPart = mask ? `m:${mask}${mask === "viewfinder" ? Math.floor(timeSec * 1.6) % 2 : ""}` : "m:-";
  const cutPart = cutTransitionVisible(cut) ? `c:${cut.kind}:${Math.round(cut.progress01 * 90)}` : "c:-";
  return `${maskPart}|${cutPart}`;
}
