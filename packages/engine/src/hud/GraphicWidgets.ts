import type { InfographicHudWidget } from "@mehan-studio/schema";

/**
 * F8 HUD graphics: a badge, true/false stamps, a mini bar chart, an archival photo frame, a
 * tear-off calendar, an analog clock and a route map. Drawn on the HUD canvas in its pixel space
 * (the safe-zone spec), animated by the time since the widget appeared (closed form).
 */

export const GRAPHIC_WIDGET_KINDS: ReadonlySet<InfographicHudWidget["kind"]> = new Set([
  "badge",
  "stamp_check",
  "stamp_cross",
  "mini_chart",
  "archival_photo",
  "calendar",
  "clock",
  "map_route",
]);

interface Frame {
  widthPx: number;
  heightPx: number;
  portrait: boolean;
  /** Top of the area under the platform's own interface (portrait) or the top margin. */
  topY: number;
  fontFamily: string;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const outBack = (x: number): number => {
  const t = clamp01(x) - 1;
  return 1 + 2.7 * t * t * t + 1.7 * t * t;
};

function anchorOf(w: InfographicHudWidget, f: Frame, boxW: number, boxH: number, fallback: InfographicHudWidget["position"]): [number, number] {
  if (w.screenAnchor) return [w.screenAnchor[0] * f.widthPx - boxW / 2, w.screenAnchor[1] * f.heightPx - boxH / 2];
  const margin = f.portrait ? 64 : 48;
  const pos = w.position === "top_center" ? fallback : w.position;
  switch (pos) {
    case "top_left":
      return [margin, f.topY];
    case "top_right":
      return [f.widthPx - margin - boxW, f.topY];
    case "bottom_left":
      return [margin, f.heightPx * (f.portrait ? 0.6 : 0.62) - boxH];
    case "bottom_right":
      return [f.widthPx - margin - boxW, f.heightPx * (f.portrait ? 0.6 : 0.62) - boxH];
    case "center_top":
      return [(f.widthPx - boxW) / 2, f.heightPx * 0.3 - boxH / 2];
    default:
      return [(f.widthPx - boxW) / 2, f.topY];
  }
}

function popAbout(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, rotRad = 0): void {
  ctx.translate(cx, cy);
  if (rotRad) ctx.rotate(rotRad);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke?: string): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(22, h * 0.18));
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

export function drawGraphicWidget(
  ctx: CanvasRenderingContext2D,
  w: InfographicHudWidget,
  elapsedSec: number,
  durationSec: number,
  f: Frame,
): void {
  const accent = w.accentHex ?? "#fbbf24";
  const s = f.portrait ? 1.25 : 1;
  const font = (weight: number, px: number) => `${weight} ${Math.round(px * s)}px "${f.fontFamily}", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  switch (w.kind) {
    case "badge": {
      const text = (w.title ?? "Fact").toUpperCase();
      ctx.font = font(800, 30);
      const bw = ctx.measureText(text).width + 120 * s;
      const bh = 70 * s;
      const [x, y] = anchorOf(w, f, bw, bh, "top_left");
      popAbout(ctx, x + bw / 2, y + bh / 2, outBack(elapsedSec / 0.35));
      card(ctx, x, y, bw, bh, "rgba(15, 23, 42, 0.88)", accent);
      // A star seal at the left.
      const cx = x + 40 * s;
      const cy = y + bh / 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = (i % 2 === 0 ? 22 : 10) * s;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2 + elapsedSec * 0.8;
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "left";
      ctx.fillText(text, x + 76 * s, cy + 1);
      return;
    }
    case "stamp_check":
    case "stamp_cross": {
      const yes = w.kind === "stamp_check";
      const colour = yes ? "#16a34a" : "#dc2626";
      const r = (f.portrait ? 150 : 120) * s * 0.8;
      const [x, y] = anchorOf(w, f, r * 2, r * 2, "center_top");
      const cx = x + r;
      const cy = y + r;
      // Slammed down: big and rotated, then settles with a small bounce.
      const k = clamp01(elapsedSec / 0.22);
      const scale = k < 1 ? 2.2 - 1.2 * k : 1 + 0.06 * Math.exp(-(elapsedSec - 0.22) * 9) * Math.cos((elapsedSec - 0.22) * 30);
      popAbout(ctx, cx, cy, scale, -0.21);
      ctx.globalAlpha *= Math.min(1, 0.4 + k);
      ctx.lineWidth = 10 * s;
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 22 * s;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (yes) {
        ctx.moveTo(cx - r * 0.42, cy - r * 0.02);
        ctx.lineTo(cx - r * 0.1, cy + r * 0.3);
        ctx.lineTo(cx + r * 0.46, cy - r * 0.34);
      } else {
        ctx.moveTo(cx - r * 0.36, cy - r * 0.36);
        ctx.lineTo(cx + r * 0.36, cy + r * 0.36);
        ctx.moveTo(cx + r * 0.36, cy - r * 0.36);
        ctx.lineTo(cx - r * 0.36, cy + r * 0.36);
      }
      ctx.stroke();
      if (w.title) {
        ctx.fillStyle = colour;
        ctx.font = font(900, 34);
        ctx.fillText(w.title.toUpperCase(), cx, cy + r * 0.66);
      }
      return;
    }
    case "mini_chart": {
      const values = (w.chartValues ?? []).slice(0, 6);
      if (values.length === 0) return;
      const cw = Math.min(f.widthPx - 96, (f.portrait ? 760 : 620) * (f.portrait ? 1 : 1));
      const ch = (f.portrait ? 380 : 300) * (f.portrait ? 1 : 1);
      const [x, y] = anchorOf(w, f, cw, ch, "top_center");
      popAbout(ctx, x + cw / 2, y + ch / 2, outBack(elapsedSec / 0.3));
      card(ctx, x, y, cw, ch, "rgba(15, 23, 42, 0.86)", accent);
      if (w.title) {
        ctx.fillStyle = "#f8fafc";
        ctx.font = font(800, 24);
        ctx.fillText(w.title.toUpperCase(), x + cw / 2, y + 34 * s);
      }
      const max = Math.max(...values.map((v) => v.value), 1e-6);
      const plotTop = y + (w.title ? 70 : 30) * s;
      const plotBottom = y + ch - 56 * s;
      const slot = (cw - 60) / values.length;
      values.forEach((v, i) => {
        // Bars grow one after another.
        const grow = smooth((elapsedSec - 0.15 - i * 0.12) / 0.55);
        const h = (plotBottom - plotTop) * (v.value / max) * grow;
        const bx = x + 30 + slot * i + slot * 0.18;
        const bw = slot * 0.64;
        ctx.fillStyle = i === values.length - 1 ? accent : "rgba(148, 163, 184, 0.9)";
        ctx.beginPath();
        ctx.roundRect(bx, plotBottom - h, bw, Math.max(1, h), 6);
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.font = font(800, 20);
        if (grow > 0.6) ctx.fillText(formatValue(v.value), bx + bw / 2, plotBottom - h - 16 * s);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = font(700, 18);
        ctx.fillText(v.label, bx + bw / 2, plotBottom + 24 * s);
      });
      return;
    }
    case "archival_photo": {
      // A photo frame over the (sepia) picture: dark surround, white border, a caption strip.
      const pw = f.widthPx * (f.portrait ? 0.84 : 0.62);
      const ph = f.heightPx * (f.portrait ? 0.42 : 0.66);
      const px = (f.widthPx - pw) / 2;
      const py = f.heightPx * (f.portrait ? 0.24 : 0.12);
      const k = smooth(elapsedSec / 0.3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, f.widthPx, f.heightPx);
      ctx.rect(px, py, pw, ph);
      ctx.fillStyle = `rgba(22, 16, 10, ${(0.72 * k).toFixed(3)})`;
      ctx.fill("evenodd");
      ctx.restore();
      const border = Math.max(10, pw * 0.028);
      ctx.lineWidth = border;
      ctx.strokeStyle = "rgba(244, 236, 220, 0.97)";
      ctx.strokeRect(px - border / 2, py - border / 2, pw + border, ph + border);
      // Worn corners.
      ctx.fillStyle = "rgba(214, 196, 160, 0.9)";
      for (const [cx, cy, rot] of [
        [px, py, -0.6],
        [px + pw, py, 0.6],
      ] as const) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillRect(-48 * s, -14 * s, 96 * s, 28 * s);
        ctx.restore();
      }
      const capY = py + ph + border + 40 * s;
      if (w.title) {
        ctx.fillStyle = "rgba(250, 244, 230, 0.98)";
        ctx.font = font(800, 30);
        ctx.fillText(w.title, f.widthPx / 2, capY);
      }
      if (w.subtitle) {
        ctx.fillStyle = "rgba(226, 214, 190, 0.95)";
        ctx.font = font(600, 22);
        ctx.fillText(w.subtitle, f.widthPx / 2, capY + 38 * s);
      }
      return;
    }
    case "calendar": {
      const cw = 230 * s;
      const chh = 250 * s;
      const [x, y] = anchorOf(w, f, cw, chh, "top_right");
      popAbout(ctx, x + cw / 2, y + chh / 2, outBack(elapsedSec / 0.3));
      card(ctx, x, y, cw, chh, "rgba(250, 248, 243, 0.97)");
      ctx.fillStyle = accent === "#fbbf24" ? "#dc2626" : accent;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, 62 * s, [18, 18, 0, 0]);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = font(800, 22);
      ctx.fillText((w.title ?? "Date").toUpperCase(), x + cw / 2, y + 31 * s);
      // The page flips from the earlier date to the new one at 40 % of the widget's life.
      const flipAt = Math.min(1.2, durationSec * 0.4);
      const flip = w.dateFromText ? clamp01((elapsedSec - flipAt) / 0.35) : 1;
      const text = flip < 0.5 && w.dateFromText ? w.dateFromText : (w.dateText ?? "");
      const squash = w.dateFromText ? Math.abs(Math.cos(flip * Math.PI)) : 1;
      ctx.save();
      ctx.translate(x + cw / 2, y + 62 * s + (chh - 62 * s) / 2);
      ctx.scale(1, Math.max(0.04, squash));
      ctx.fillStyle = "#111827";
      ctx.font = font(900, text.length > 6 ? 40 : 64);
      ctx.fillText(text, 0, 0);
      ctx.restore();
      return;
    }
    case "clock": {
      const r = 110 * s;
      const [x, y] = anchorOf(w, f, r * 2, r * 2 + 50 * s, "top_right");
      const cx = x + r;
      const cy = y + r;
      popAbout(ctx, cx, cy, outBack(elapsedSec / 0.3));
      ctx.fillStyle = "rgba(250, 248, 243, 0.97)";
      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 8 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineCap = "round";
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        ctx.lineWidth = (i % 3 === 0 ? 6 : 3) * s;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r * 0.78, cy - Math.cos(a) * r * 0.78);
        ctx.lineTo(cx + Math.sin(a) * r * 0.9, cy - Math.cos(a) * r * 0.9);
        ctx.stroke();
      }
      const from = w.clockFromH ?? 9;
      const to = w.clockToH ?? from;
      const hour = from + (to - from) * smooth((elapsedSec - 0.2) / Math.max(0.6, durationSec - 0.6));
      const minuteA = (hour % 1) * Math.PI * 2;
      const hourA = ((hour % 12) / 12) * Math.PI * 2;
      for (const [a, len, width, colour] of [
        [hourA, 0.5, 9, "#111827"],
        [minuteA, 0.74, 5, "#111827"],
      ] as const) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width * s;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.sin(a) * r * len, cy - Math.cos(a) * r * len);
        ctx.stroke();
      }
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, 9 * s, 0, Math.PI * 2);
      ctx.fill();
      if (w.title) {
        ctx.fillStyle = "#f8fafc";
        ctx.font = font(800, 24);
        ctx.shadowColor = "rgba(0,0,0,0.6)";
        ctx.shadowBlur = 8;
        ctx.fillText(w.title, cx, cy + r + 34 * s);
      }
      return;
    }
    case "map_route": {
      const mw = Math.min(f.widthPx - 96, f.portrait ? 820 : 640);
      const mh = f.portrait ? 460 : 340;
      const [x, y] = anchorOf(w, f, mw, mh, "top_center");
      popAbout(ctx, x + mw / 2, y + mh / 2, outBack(elapsedSec / 0.3));
      card(ctx, x, y, mw, mh, "rgba(239, 228, 200, 0.97)", "#8b6b3e");
      // Coastline doodles.
      ctx.strokeStyle = "rgba(120, 96, 60, 0.45)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= 24; i += 1) {
        const t = i / 24;
        const px = x + 30 + t * (mw - 60);
        const py = y + mh * 0.78 + Math.sin(t * 9) * 14 + Math.sin(t * 23) * 6;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      const a: [number, number] = [x + mw * 0.16, y + mh * 0.62];
      const b: [number, number] = [x + mw * 0.84, y + mh * 0.32];
      const c: [number, number] = [x + mw * 0.5, y + mh * 0.12];
      const at = (t: number): [number, number] => [
        (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
        (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
      ];
      const prog = smooth((elapsedSec - 0.25) / Math.max(0.8, durationSec - 0.8));
      ctx.setLineDash([14, 12]);
      ctx.lineWidth = 6;
      ctx.strokeStyle = accent === "#fbbf24" ? "#b91c1c" : accent;
      ctx.beginPath();
      for (let i = 0; i <= 40; i += 1) {
        const t = (i / 40) * prog;
        const [px, py] = at(t);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [p, label] of [
        [a, w.leftLabel],
        [b, w.rightLabel],
      ] as const) {
        ctx.fillStyle = "#1f2937";
        ctx.beginPath();
        ctx.arc(p[0], p[1], 10, 0, Math.PI * 2);
        ctx.fill();
        if (label) {
          ctx.font = font(800, 22);
          ctx.fillText(label, p[0], p[1] + 34);
        }
      }
      const [hx, hy] = at(prog);
      ctx.fillStyle = "#b91c1c";
      ctx.beginPath();
      ctx.arc(hx, hy - 18, 14, Math.PI, 0);
      ctx.lineTo(hx, hy);
      ctx.closePath();
      ctx.fill();
      if (w.title) {
        ctx.fillStyle = "#3f2d14";
        ctx.font = font(800, 24);
        ctx.fillText(w.title.toUpperCase(), x + mw / 2, y + mh - 28);
      }
      return;
    }
    default:
      return;
  }
}

function formatValue(v: number): string {
  if (v >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${+(v / 1e3).toFixed(0)}k`;
  return `${+v.toFixed(v < 10 ? 1 : 0)}`;
}
