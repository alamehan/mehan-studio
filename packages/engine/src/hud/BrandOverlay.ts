import type { SceneDocumentV1, WordTimingUnit } from "@mehan-studio/schema";
import { evaluateHudSpringPop } from "../math/SpringBounceKinematics.js";
import type { CanvasSafeZoneSpec, CaptionPillChunk, RectPx } from "./CaptionHudLayer.js";

/**
 * Brand Kit overlays drawn on the HUD canvas, so the preview and the MP4 show the same thing:
 * a caption preset (the look of the spoken-word captions) and a watermark (text or image).
 */

export type CaptionRenderMode = "pill" | "outline" | "box" | "plain" | "highlight";
export type CaptionPosition = "upper" | "middle" | "lower";

export interface CaptionPresetSpec {
  id: string;
  mode: CaptionRenderMode;
  /** Any CSS font family; uploaded fonts are registered with `FontFace` before use. */
  fontFamily: string;
  fontWeight: number;
  /** Multiplies the base size (46 px at 16:9, 52 px otherwise). */
  sizeScale: number;
  textCss: string;
  /** Colour of the word being spoken. */
  accentCss: string;
  /** Pill, box or highlight fill. */
  fillCss: string;
  /** Outline colour (outline mode) or pill border. */
  strokeCss: string;
  /** Outline width as a fraction of the font size. */
  strokeScale: number;
  radiusPx: number;
  maxWords: number;
  position: CaptionPosition;
  uppercase: boolean;
  /** Pop the spoken word. */
  pop: boolean;
}

export const CAPTION_PRESET_IDS = ["pop-pill", "bold-outline", "clean-box", "minimal", "karaoke", "comic"] as const;
export type CaptionPresetId = (typeof CAPTION_PRESET_IDS)[number];

const BASE_FONT = "Bricolage Grotesque";

/** The six built-in presets; the Brand Kit edits a copy of one of them. */
export const CAPTION_PRESETS: Record<CaptionPresetId, CaptionPresetSpec> = {
  "pop-pill": {
    id: "pop-pill",
    mode: "pill",
    fontFamily: BASE_FONT,
    fontWeight: 800,
    sizeScale: 1,
    textCss: "#ffffff",
    accentCss: "#fde047",
    fillCss: "rgba(12, 16, 28, 0.82)",
    strokeCss: "rgba(255, 255, 255, 0.18)",
    strokeScale: 0,
    radiusPx: 28,
    maxWords: 3,
    position: "lower",
    uppercase: false,
    pop: true,
  },
  "bold-outline": {
    id: "bold-outline",
    mode: "outline",
    fontFamily: BASE_FONT,
    fontWeight: 900,
    sizeScale: 1.12,
    textCss: "#ffffff",
    accentCss: "#fde047",
    fillCss: "transparent",
    strokeCss: "#0b1120",
    strokeScale: 0.22,
    radiusPx: 0,
    maxWords: 3,
    position: "lower",
    uppercase: false,
    pop: true,
  },
  "clean-box": {
    id: "clean-box",
    mode: "box",
    fontFamily: "Figtree",
    fontWeight: 600,
    sizeScale: 0.86,
    textCss: "#f8fafc",
    accentCss: "#ffffff",
    fillCss: "rgba(0, 0, 0, 0.62)",
    strokeCss: "transparent",
    strokeScale: 0,
    radiusPx: 8,
    maxWords: 4,
    position: "lower",
    uppercase: false,
    pop: false,
  },
  minimal: {
    id: "minimal",
    mode: "plain",
    fontFamily: "Figtree",
    fontWeight: 600,
    sizeScale: 0.8,
    textCss: "#ffffff",
    accentCss: "#ffffff",
    fillCss: "transparent",
    strokeCss: "rgba(0, 0, 0, 0.55)",
    strokeScale: 0,
    radiusPx: 0,
    maxWords: 4,
    position: "lower",
    uppercase: false,
    pop: false,
  },
  karaoke: {
    id: "karaoke",
    mode: "highlight",
    fontFamily: BASE_FONT,
    fontWeight: 800,
    sizeScale: 1,
    textCss: "#ffffff",
    accentCss: "#111827",
    fillCss: "#facc15",
    strokeCss: "#0b1120",
    strokeScale: 0.16,
    radiusPx: 12,
    maxWords: 3,
    position: "lower",
    uppercase: false,
    pop: false,
  },
  comic: {
    id: "comic",
    mode: "outline",
    fontFamily: BASE_FONT,
    fontWeight: 900,
    sizeScale: 1.2,
    textCss: "#fde047",
    accentCss: "#ffffff",
    fillCss: "transparent",
    strokeCss: "#000000",
    strokeScale: 0.26,
    radiusPx: 0,
    maxWords: 2,
    position: "middle",
    uppercase: true,
    pop: true,
  },
};

export type WatermarkPosition = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";

export interface WatermarkSpec {
  kind: "text" | "image";
  text?: string;
  /** Decoded image (SVG or PNG) for `kind: "image"`; its natural size sets the aspect. */
  image?: CanvasImageSource & { width: number; height: number };
  /** Cache key for the image (changes when the logo changes). */
  imageKey?: string;
  fontFamily?: string;
  position: WatermarkPosition;
  /** Height of the mark as a percentage of the frame's shorter side (2–30). */
  sizePct: number;
  /** 0–100. */
  opacityPct: number;
  /** `always`, only the last 3 s (`end`), or the first and last 3 s (`start-end`). */
  display: "always" | "end" | "start-end";
  /** Dim the mark while a caption overlaps it. */
  captionAware: boolean;
}

export interface BrandOverlaySpec {
  /** The Brand Kit turned captions off. */
  hideCaptions?: boolean;
  caption?: CaptionPresetSpec;
  watermark?: WatermarkSpec;
}

export function captionBaseFontPx(canvasFormat: SceneDocumentV1["canvasFormat"]): number {
  return canvasFormat === "16:9" ? 46 : 52;
}

export function presetFontPx(preset: CaptionPresetSpec, canvasFormat: SceneDocumentV1["canvasFormat"]): number {
  return Math.round(captionBaseFontPx(canvasFormat) * Math.min(1.8, Math.max(0.5, preset.sizeScale)));
}

export function presetFontCss(preset: CaptionPresetSpec, canvasFormat: SceneDocumentV1["canvasFormat"]): string {
  return `${preset.fontWeight} ${presetFontPx(preset, canvasFormat)}px "${preset.fontFamily}", "${BASE_FONT}", sans-serif`;
}

/** Caption centre line for a preset position, inside the platform safe zone. */
export function presetAnchorY(preset: CaptionPresetSpec, spec: CanvasSafeZoneSpec): number {
  if (preset.position === "middle") return Math.round(spec.heightPx * 0.5);
  if (preset.position === "upper") {
    const header = spec.exclusionBoxes.find((b) => b.id === "top_header");
    return Math.round((header ? header.y + header.height : 0) + spec.heightPx * 0.1);
  }
  return spec.captionAnchorY;
}

export function presetDisplayText(preset: CaptionPresetSpec | undefined, text: string): string {
  return preset?.uppercase ? text.toLocaleUpperCase() : text;
}

/** Draws the active caption chunk in a Brand Kit preset. */
export function drawPresetCaption(
  ctx: CanvasRenderingContext2D,
  active: CaptionPillChunk,
  activeWord: WordTimingUnit | undefined,
  preset: CaptionPresetSpec,
  canvasFormat: SceneDocumentV1["canvasFormat"],
  timeSec: number,
): void {
  const fontPx = presetFontPx(preset, canvasFormat);
  const lineHeight = Math.round(fontPx * 1.24);
  const box = active.boundingBoxPx;
  ctx.save();
  ctx.font = presetFontCss(preset, canvasFormat);
  ctx.textBaseline = "middle";

  if ((preset.mode === "pill" || preset.mode === "box") && preset.fillCss !== "transparent") {
    ctx.fillStyle = preset.fillCss;
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, preset.radiusPx);
    ctx.fill();
    if (preset.strokeCss !== "transparent") {
      ctx.strokeStyle = preset.strokeCss;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  const outlined = preset.mode === "outline" || preset.mode === "highlight";
  if (outlined) {
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.strokeStyle = preset.strokeCss;
    ctx.lineWidth = Math.max(2, fontPx * preset.strokeScale);
  }
  if (preset.mode === "outline" || preset.mode === "plain") {
    ctx.shadowColor = preset.mode === "plain" ? preset.strokeCss : "rgba(8, 12, 20, 0.6)";
    ctx.shadowBlur = preset.mode === "plain" ? 10 : 12;
    ctx.shadowOffsetY = preset.mode === "plain" ? 2 : 4;
  }

  let ptr = 0;
  for (let li = 0; li < active.lines.length; li += 1) {
    const words = active.lineWords?.[li] ?? active.words.slice(ptr, ptr + active.lines[li]!.split(/\s+/).length);
    ptr += words.length;
    // Words are drawn one by one; a thick outline eats into a plain space, so outlined styles
    // get the outline's width on top of the space.
    const gap = ctx.measureText(" ").width + (outlined ? ctx.lineWidth * 0.7 : 0);
    const tokens = words.map((w) => presetDisplayText(preset, w.display));
    const widths = tokens.map((t) => ctx.measureText(t).width);
    const lineW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, tokens.length - 1);
    let x = box.x + (box.width - lineW) * 0.5;
    const y = box.y + 20 + lineHeight * (li + 0.5);
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i]!;
      const w = widths[i]!;
      const isActive = words[i] === activeWord;
      if (preset.mode === "highlight" && isActive) {
        const trimmed = w;
        ctx.save();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = preset.fillCss;
        ctx.beginPath();
        ctx.roundRect(x - fontPx * 0.18, y - lineHeight * 0.48, trimmed + fontPx * 0.36, lineHeight * 0.96, preset.radiusPx);
        ctx.fill();
        ctx.restore();
      }
      const scale = preset.pop && isActive ? 1 + (evaluateHudSpringPop(Math.max(0, timeSec - activeWord!.startSec), 0.16) - 1) * 0.14 + 0.05 : 1;
      ctx.save();
      ctx.translate(x + w * 0.5, y);
      ctx.scale(scale, scale);
      if (outlined && !(preset.mode === "highlight" && isActive)) ctx.strokeText(tok, -w * 0.5, 0);
      ctx.fillStyle = isActive ? preset.accentCss : preset.textCss;
      ctx.fillText(tok, -w * 0.5, 0);
      ctx.restore();
      x += w + gap;
    }
  }
  ctx.restore();
}

const END_WINDOW_SEC = 3;

export function isWatermarkVisible(mark: WatermarkSpec, timeSec: number, durationSec: number): boolean {
  if (mark.kind === "text" && !mark.text?.trim()) return false;
  if (mark.kind === "image" && !mark.image) return false;
  if (mark.display === "always") return true;
  const nearEnd = durationSec > 0 && timeSec >= durationSec - END_WINDOW_SEC;
  if (mark.display === "end") return nearEnd;
  return nearEnd || timeSec <= END_WINDOW_SEC;
}

/** Where the mark sits (canvas px), inside the platform safe zone. */
export function watermarkRect(
  mark: WatermarkSpec,
  spec: CanvasSafeZoneSpec,
  measureTextPx: (text: string, fontPx: number) => number,
): RectPx {
  const shorter = Math.min(spec.widthPx, spec.heightPx);
  const h = Math.round((shorter * Math.min(30, Math.max(2, mark.sizePct))) / 100);
  const w =
    mark.kind === "image" && mark.image
      ? Math.round((h * mark.image.width) / Math.max(1, mark.image.height))
      : Math.ceil(measureTextPx(mark.text ?? "", Math.round(h * 0.78)));
  const margin = Math.round(shorter * 0.035);
  const header = spec.exclusionBoxes.find((b) => b.id === "top_header");
  const top = (header ? header.y + header.height : 0) + margin;
  const bottomBox = spec.exclusionBoxes.find((b) => b.id.startsWith("bottom"));
  const bottom = (bottomBox ? bottomBox.y : spec.heightPx) - margin;
  const left = spec.safeContentLeftPx;
  const right = spec.safeContentRightPx;
  const col = mark.position[1];
  const row = mark.position[0];
  const x = col === "l" ? left : col === "r" ? right - w : Math.round((spec.widthPx - w) / 2);
  const y = row === "t" ? top : row === "b" ? bottom - h : Math.round((spec.heightPx - h) / 2);
  return { id: "watermark", x, y, width: w, height: h };
}

export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  mark: WatermarkSpec,
  spec: CanvasSafeZoneSpec,
  captionBox: RectPx | undefined,
): void {
  const fontFamily = mark.fontFamily ?? BASE_FONT;
  const measure = (text: string, fontPx: number) => {
    ctx.save();
    ctx.font = `700 ${fontPx}px "${fontFamily}", sans-serif`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  };
  const rect = watermarkRect(mark, spec, measure);
  const overlaps =
    mark.captionAware &&
    captionBox !== undefined &&
    rect.x < captionBox.x + captionBox.width &&
    rect.x + rect.width > captionBox.x &&
    rect.y < captionBox.y + captionBox.height &&
    rect.y + rect.height > captionBox.y;
  const alpha = (Math.min(100, Math.max(0, mark.opacityPct)) / 100) * (overlaps ? 0.3 : 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (mark.kind === "image" && mark.image) {
    ctx.drawImage(mark.image, rect.x, rect.y, rect.width, rect.height);
  } else if (mark.text) {
    const fontPx = Math.round(rect.height * 0.78);
    ctx.font = `700 ${fontPx}px "${fontFamily}", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = Math.max(2, fontPx * 0.12);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(mark.text, rect.x, rect.y + rect.height / 2);
  }
  ctx.restore();
}

export function watermarkStateKey(mark: WatermarkSpec | undefined, visible: boolean, dimmed: boolean): string {
  if (!mark || !visible) return "wm:none";
  return `wm:${mark.kind}:${mark.text ?? ""}:${mark.imageKey ?? ""}:${mark.position}:${mark.sizePct}:${mark.opacityPct}:${dimmed ? 1 : 0}`;
}

export function captionPresetStateKey(preset: CaptionPresetSpec | undefined): string {
  return preset ? JSON.stringify(preset) : "preset:none";
}
