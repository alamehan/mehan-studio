import type {
  EpisodeWordMap,
  InfographicHudWidget,
  SceneDocumentV1,
  WordTimingUnit,
} from "@mehan-studio/schema";
import type { CaptionThemeConfig } from "@mehan-studio/styles";
import { evaluateHudSpringPop } from "../math/SpringBounceKinematics.js";
import {
  type CameraMaskKind,
  type CutTransitionState,
  cinematicHudKey,
  cutTransitionVisible,
  drawCameraMask,
  drawCutTransition,
} from "./CinematicHud.js";
import { drawGraphicWidget, GRAPHIC_WIDGET_KINDS } from "./GraphicWidgets.js";
import {
  type BrandOverlaySpec,
  captionPresetStateKey,
  drawPresetCaption,
  drawWatermark,
  isWatermarkVisible,
  watermarkStateKey,
} from "./BrandOverlay.js";

export interface RectPx {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasSafeZoneSpec {
  canvasFormat: SceneDocumentV1["canvasFormat"];
  widthPx: number;
  heightPx: number;
  safeContentLeftPx: number;
  safeContentRightPx: number;
  safeZoneInnerWidthPx: number;
  captionAnchorY: number;
  exclusionBoxes: RectPx[];
}

export interface CaptionPillChunk {
  beatId: string;
  startSec: number;
  endSec: number;
  words: WordTimingUnit[];
  lines: string[];
  lineWords?: WordTimingUnit[][];
  boundingBoxPx: RectPx;
}

export interface ResolvedHudOverlayItem {
  id: string;
  startSec: number;
  endSec: number;
  kind:
    | "year_stamp"
    | "formula_card"
    | "metric_callout"
    | "pointer_arrow"
    | "sketch_circle"
    | "highlight_box";
  content: string;
  /**
   * Optional normalized `[0..1, 0..1]` 3D target screen projection (`0,0` top-left).
   */
  targetScreenNorm?: [number, number];
}

export function getCanvasSafeZoneSpec(
  canvasFormat: SceneDocumentV1["canvasFormat"],
): CanvasSafeZoneSpec {
  switch (canvasFormat) {
    case "16:9":
      return {
        canvasFormat: "16:9",
        widthPx: 1920,
        heightPx: 1080,
        safeContentLeftPx: 140,
        safeContentRightPx: 1780,
        safeZoneInnerWidthPx: 1640,
        captionAnchorY: 912,
        exclusionBoxes: [
          { id: "top_header", x: 0, y: 0, width: 1920, height: 80 },
          { id: "bottom_scrubber", x: 0, y: 980, width: 1920, height: 100 },
        ],
      };
    case "1:1":
      return {
        canvasFormat: "1:1",
        widthPx: 1080,
        heightPx: 1080,
        safeContentLeftPx: 72,
        safeContentRightPx: 1008,
        safeZoneInnerWidthPx: 936,
        captionAnchorY: 820,
        exclusionBoxes: [
          { id: "top_header", x: 0, y: 0, width: 1080, height: 84 },
          { id: "bottom_bar", x: 0, y: 960, width: 1080, height: 120 },
        ],
      };
    case "9:16":
    default:
      return {
        canvasFormat: "9:16",
        widthPx: 1080,
        heightPx: 1920,
        safeContentLeftPx: 64,
        safeContentRightPx: 912, // Leaves 168px margin before right_action_rail (x=932..1080)
        safeZoneInnerWidthPx: 848,
        captionAnchorY: 1380,
        exclusionBoxes: [
          { id: "top_header", x: 0, y: 0, width: 1080, height: 140 },
          { id: "right_action_rail", x: 932, y: 690, width: 148, height: 920 },
          { id: "bottom_metadata", x: 0, y: 1620, width: 1080, height: 300 },
        ],
      };
  }
}

/**
 * Deterministic calibrated pixel-width estimator when no DOM 2D context is provided (e.g. Node CLI linter).
 */
export function estimateTextWidthPx(
  text: string,
  fontSizePx: number,
  fontFamily: string,
  measureFn?: (str: string) => number,
): number {
  if (measureFn) {
    return measureFn(text);
  }
  const monoFactor = fontFamily === "Geist Mono" ? 0.62 : 0;
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (monoFactor > 0) {
      units += monoFactor;
      continue;
    }
    const ch = text[i]!;
    if ("ilIj!|.,:;'".includes(ch)) units += 0.32;
    else if ("mwMW@#%&".includes(ch)) units += 0.86;
    else if (ch === " ") units += 0.3;
    else if (ch >= "A" && ch <= "Z") units += 0.68;
    else units += 0.56;
  }
  return Math.ceil(units * fontSizePx);
}

export function rectsIntersectPx(a: RectPx, b: RectPx): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export interface CaptionLayoutOptions {
  canvasFormat: SceneDocumentV1["canvasFormat"];
  fontFamily?: string;
  fontSizePx?: number;
  maxWordsPerPill?: number;
  /** Caption centre line (canvas px); defaults to the format's safe-zone anchor. */
  anchorY?: number;
  /** Text as drawn (for example upper case), so measuring matches drawing. */
  transformText?: (text: string) => string;
  /**
   * Optional override used in Safe-Zone linter tests to verify overflow detection.
   */
  overrideMaxInnerWidthPx?: number;
  measureTextPx?: (str: string) => number;
}

/**
 * Groups `WordTimingUnit`s into `1..4`-word kinetic caption pills whose rendered pixel boxes
 * stay strictly inside `safeZoneInnerWidthPx` (`<= 2` lines, safe for long Indonesian words).
 */
export function computeCaptionChunks(
  wordMap: EpisodeWordMap,
  options: CaptionLayoutOptions,
): CaptionPillChunk[] {
  const spec = getCanvasSafeZoneSpec(options.canvasFormat);
  const fontFamily = options.fontFamily ?? "Bricolage Grotesque";
  const fontSizePx = options.fontSizePx ?? (options.canvasFormat === "16:9" ? 46 : 52);
  const horizontalPadPx = 32;
  const verticalPadPx = 20;
  const lineHeightPx = Math.round(fontSizePx * 1.24);
  const maxInnerTextWidth =
    (options.overrideMaxInnerWidthPx ?? spec.safeZoneInnerWidthPx) - horizontalPadPx * 2;
  const maxWords = options.maxWordsPerPill ?? 4;
  const tx = options.transformText ?? ((t: string) => t);
  const anchorY = options.anchorY ?? spec.captionAnchorY;

  const wrapWordsIntoLines = (
    words: WordTimingUnit[],
  ): { lines: string[]; lineWords: WordTimingUnit[][]; maxLinePx: number } => {
    const lines: string[] = [];
    const lineWords: WordTimingUnit[][] = [];
    let currentLine = "";
    let currentGroup: WordTimingUnit[] = [];
    let maxLinePx = 0;

    for (const w of words) {
      const shown = tx(w.display);
      const candidate = currentLine ? `${currentLine} ${shown}` : shown;
      const width = estimateTextWidthPx(candidate, fontSizePx, fontFamily, options.measureTextPx);
      if (currentLine && width > maxInnerTextWidth) {
        const curWidth = estimateTextWidthPx(currentLine, fontSizePx, fontFamily, options.measureTextPx);
        if (curWidth > maxLinePx) maxLinePx = curWidth;
        lines.push(currentLine);
        lineWords.push(currentGroup);
        currentLine = shown;
        currentGroup = [w];
      } else {
        currentLine = candidate;
        currentGroup.push(w);
      }
    }
    if (currentLine) {
      const curWidth = estimateTextWidthPx(currentLine, fontSizePx, fontFamily, options.measureTextPx);
      if (curWidth > maxLinePx) maxLinePx = curWidth;
      lines.push(currentLine);
      lineWords.push(currentGroup);
    }
    return { lines, lineWords, maxLinePx };
  };

  const chunks: CaptionPillChunk[] = [];

  for (const beat of wordMap.beats) {
    if (beat.words.length === 0) continue;

    let cursor = 0;
    while (cursor < beat.words.length) {
      const group: WordTimingUnit[] = [beat.words[cursor]!];
      cursor += 1;

      while (cursor < beat.words.length && group.length < maxWords) {
        const nextWord = beat.words[cursor]!;
        const gapSec = nextWord.startSec - group[group.length - 1]!.endSec;
        if (gapSec > 0.45) break;

        const trial = [...group, nextWord];
        const wrappedTrial = wrapWordsIntoLines(trial);
        if (wrappedTrial.lines.length > 2 || wrappedTrial.maxLinePx > maxInnerTextWidth) {
          break;
        }
        group.push(nextWord);
        cursor += 1;
      }

      const wrapped = wrapWordsIntoLines(group);
      const pillWidth = Math.ceil(wrapped.maxLinePx + horizontalPadPx * 2);
      const pillHeight = Math.ceil(wrapped.lines.length * lineHeightPx + verticalPadPx * 2);
      const safeCenterX = (spec.safeContentLeftPx + spec.safeContentRightPx) * 0.5;
      const pillX = Math.max(spec.safeContentLeftPx, Math.round(safeCenterX - pillWidth * 0.5));
      const pillY = Math.round(anchorY - pillHeight * 0.5);

      chunks.push({
        beatId: beat.beatId,
        startSec: group[0]!.startSec,
        endSec: group[group.length - 1]!.endSec,
        words: group,
        lines: wrapped.lines,
        lineWords: wrapped.lineWords,
        boundingBoxPx: {
          id: `caption-${beat.beatId}-${group[0]!.index}`,
          x: pillX,
          y: pillY,
          width: pillWidth,
          height: pillHeight,
        },
      });
    }
  }

  return chunks;
}

function outBackPop(uRaw: number): number {
  const u = uRaw <= 0 ? 0 : uRaw >= 1 ? 1 : uRaw;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const m = u - 1;
  return 1 + c3 * m * m * m + c1 * m * m;
}

function drawActiveHudOverlays(
  ctx2d: CanvasRenderingContext2D,
  overlays: readonly ResolvedHudOverlayItem[],
  spec: CanvasSafeZoneSpec,
  theme: CaptionThemeConfig,
  timeSec: number,
): void {
  const activeList = overlays.filter((o) => timeSec >= o.startSec && timeSec <= o.endSec);
  if (activeList.length === 0) return;

  const topSafeY = spec.canvasFormat === "9:16" ? 168 : 104;
  let stackY = topSafeY;

  for (const item of activeList) {
    const elapsed = timeSec - item.startSec;
    const remaining = item.endSec - timeSec;
    const popScale = elapsed < 0.24 ? outBackPop(elapsed / 0.24) : 1.0;
    const alpha = remaining < 0.2 ? Math.max(0, remaining / 0.2) : Math.min(1, elapsed / 0.12);
    if (alpha <= 0.01) continue;

    ctx2d.save();
    ctx2d.globalAlpha = alpha;

    if (
      (item.kind === "sketch_circle" ||
        item.kind === "pointer_arrow" ||
        item.kind === "highlight_box") &&
      item.targetScreenNorm
    ) {
      const tx = Math.max(
        spec.safeContentLeftPx + 90,
        Math.min(spec.safeContentRightPx - 90, item.targetScreenNorm[0] * spec.widthPx),
      );
      const ty = Math.max(
        topSafeY + 70,
        Math.min(spec.captionAnchorY - 150, item.targetScreenNorm[1] * spec.heightPx),
      );
      const drawProgress = Math.min(1, elapsed / 0.34);

      ctx2d.strokeStyle = theme.activeWordAccentCss;
      ctx2d.lineWidth = 4.5;
      ctx2d.lineCap = "round";
      ctx2d.lineJoin = "round";

      if (item.kind === "sketch_circle") {
        // Hand-drawn organic double-pass sketch ring around target subject/prop
        ctx2d.beginPath();
        ctx2d.ellipse(
          tx,
          ty,
          76 * popScale,
          56 * popScale,
          -0.12,
          0,
          Math.PI * 2 * drawProgress,
        );
        ctx2d.stroke();
      } else if (item.kind === "highlight_box") {
        const bw = 156 * popScale;
        const bh = 112 * popScale;
        ctx2d.strokeRect(tx - bw * 0.5, ty - bh * 0.5, bw, bh);
      } else {
        // Hand-drawn curved pointer arrow from label down toward target
        const startX = Math.max(spec.safeContentLeftPx + 40, tx - 115);
        const startY = Math.max(topSafeY + 28, ty - 95);
        ctx2d.beginPath();
        ctx2d.moveTo(startX, startY);
        ctx2d.quadraticCurveTo(startX + 68, startY - 14, tx - 14, ty - 18);
        ctx2d.stroke();
        if (drawProgress > 0.7) {
          ctx2d.beginPath();
          ctx2d.moveTo(tx - 32, ty - 22);
          ctx2d.lineTo(tx - 12, ty - 16);
          ctx2d.lineTo(tx - 20, ty - 36);
          ctx2d.stroke();
        }
      }

      // Crisp callout tag pill above sketch ring/arrow
      const tagFontPx = spec.canvasFormat === "16:9" ? 28 : 30;
      ctx2d.font = `700 ${tagFontPx}px "${theme.fontFamily}", sans-serif`;
      const tw = ctx2d.measureText(item.content).width;
      const pw = Math.min(spec.safeZoneInnerWidthPx, Math.ceil(tw + 34));
      const ph = tagFontPx + 20;
      const px = Math.max(
        spec.safeContentLeftPx,
        Math.min(spec.safeContentRightPx - pw, Math.round(tx - pw * 0.5)),
      );
      const py = Math.max(topSafeY, Math.round(ty - 102));

      ctx2d.fillStyle = theme.pillBgCss;
      ctx2d.strokeStyle = theme.activeWordAccentCss;
      ctx2d.lineWidth = 2.5;
      ctx2d.beginPath();
      ctx2d.roundRect(px, py, pw, ph, Math.max(6, theme.borderRadiusPx - 2));
      ctx2d.fill();
      ctx2d.stroke();

      ctx2d.fillStyle = theme.textCss;
      ctx2d.textBaseline = "middle";
      ctx2d.fillText(item.content, px + 17, py + ph * 0.5);
      ctx2d.restore();
      continue;
    }

    // Editorial upper-left badge card (`year_stamp`, `formula_card`, `metric_callout`)
    const isStamp = item.kind === "year_stamp";
    const badgeFontPx = isStamp
      ? spec.canvasFormat === "16:9"
        ? 38
        : 42
      : spec.canvasFormat === "16:9"
        ? 30
        : 34;
    const fontName = item.kind === "formula_card" ? "Geist Mono" : theme.fontFamily;
    ctx2d.font = `700 ${badgeFontPx}px "${fontName}", monospace, sans-serif`;
    const textW = ctx2d.measureText(item.content).width;
    const cardW = Math.min(spec.safeZoneInnerWidthPx, Math.ceil(textW + 48));
    const cardH = badgeFontPx + 26;
    const cardX =
      spec.canvasFormat === "16:9"
        ? Math.round((spec.safeContentLeftPx + spec.safeContentRightPx - cardW) * 0.5)
        : spec.safeContentLeftPx;
    const cardY = stackY;
    stackY += cardH + 12;

    ctx2d.translate(cardX + cardW * 0.5, cardY + cardH * 0.5);
    ctx2d.scale(popScale, popScale);
    ctx2d.translate(-(cardX + cardW * 0.5), -(cardY + cardH * 0.5));

    ctx2d.fillStyle = theme.pillBgCss;
    ctx2d.strokeStyle = theme.activeWordAccentCss;
    ctx2d.lineWidth = 2.8;
    ctx2d.beginPath();
    ctx2d.roundRect(cardX, cardY, cardW, cardH, theme.borderRadiusPx);
    ctx2d.fill();
    ctx2d.stroke();

    // Accent left stripe
    ctx2d.fillStyle = theme.activeWordAccentCss;
    ctx2d.beginPath();
    ctx2d.roundRect(cardX + 8, cardY + 8, 5, cardH - 16, 3);
    ctx2d.fill();

    ctx2d.fillStyle = isStamp ? theme.activeWordAccentCss : theme.textCss;
    ctx2d.textBaseline = "middle";
    ctx2d.fillText(item.content, cardX + 24, cardY + cardH * 0.5 + 1);
    ctx2d.restore();
  }
}

export interface ResolvedInfographicHudItem {
  widget: InfographicHudWidget;
  startSec: number;
  endSec: number;
}

function drawActiveInfographicWidgets(
  ctx2d: CanvasRenderingContext2D,
  widgets: readonly ResolvedInfographicHudItem[],
  spec: CanvasSafeZoneSpec,
  theme: CaptionThemeConfig,
  timeSec: number,
): void {
  const active = widgets.filter((w) => timeSec >= w.startSec && timeSec <= w.endSec);
  if (active.length === 0) return;

  const isPortrait = spec.canvasFormat === "9:16";
  const topSafeY = isPortrait ? 132 : 46;
  const centerX = (spec.safeContentLeftPx + spec.safeContentRightPx) * 0.5;
  const maxW = spec.safeZoneInnerWidthPx;

  for (const entry of active) {
    const w = entry.widget;
    const elapsed = Math.max(0, timeSec - entry.startSec);
    const dur = Math.max(0.15, entry.endSec - entry.startSec);
    const u = Math.min(1, elapsed / dur);
    const smoothU = u * u * (3 - 2 * u);
    const remaining = Math.max(0, entry.endSec - timeSec);
    const popScale = elapsed < 0.24 ? outBackPop(elapsed / 0.24) : 1.0;
    const alpha = remaining < 0.2 ? Math.max(0, remaining / 0.2) : Math.min(1, elapsed / 0.14);
    if (alpha <= 0.01) continue;

    ctx2d.save();
    ctx2d.globalAlpha = alpha;

    if (GRAPHIC_WIDGET_KINDS.has(w.kind)) {
      drawGraphicWidget(ctx2d, w, elapsed, dur, {
        widthPx: spec.widthPx,
        heightPx: spec.heightPx,
        portrait: isPortrait,
        topY: topSafeY,
        fontFamily: theme.fontFamily,
      });
      ctx2d.restore();
      continue;
    }

    if (w.kind === "elevation_race_map") {
      const cardW = Math.min(maxW, isPortrait ? 860 : 680);
      const cardH = isPortrait ? 148 : 124;
      const cardX = Math.round(centerX - cardW * 0.5);
      const cardY = topSafeY;

      ctx2d.translate(cardX + cardW * 0.5, cardY + cardH * 0.5);
      ctx2d.scale(popScale, popScale);
      ctx2d.translate(-(cardX + cardW * 0.5), -(cardY + cardH * 0.5));

      ctx2d.fillStyle = "rgba(15, 23, 42, 0.84)";
      ctx2d.strokeStyle = w.accentHex ?? "#fbbf24";
      ctx2d.lineWidth = 3;
      ctx2d.beginPath();
      ctx2d.roundRect(cardX, cardY, cardW, cardH, 16);
      ctx2d.fill();
      ctx2d.stroke();

      if (w.title) {
        ctx2d.fillStyle = "#f8fafc";
        ctx2d.font = `800 ${isPortrait ? 20 : 17}px "${theme.fontFamily}", sans-serif`;
        ctx2d.textAlign = "left";
        ctx2d.textBaseline = "top";
        ctx2d.fillText(w.title.toUpperCase(), cardX + 20, cardY + 12);
      }

      const padX = 34;
      const plotX0 = cardX + padX;
      const plotW = cardW - padX * 2;
      const plotBaseY = cardY + cardH - 28;
      const plotTopY = cardY + (w.title ? 42 : 24);
      const plotH = Math.max(32, plotBaseY - plotTopY);

      const profile =
        w.elevationProfile && w.elevationProfile.length >= 2
          ? w.elevationProfile
          : [0.08, 0.42, 0.24, 0.72, 0.46, 0.96, 0.82];

      const sampleElevY = (t01: number): number => {
        const scaled = Math.max(0, Math.min(1, t01)) * (profile.length - 1);
        const i0 = Math.floor(scaled);
        const i1 = Math.min(profile.length - 1, i0 + 1);
        const frac = scaled - i0;
        const h01 = profile[i0]! + (profile[i1]! - profile[i0]!) * frac;
        return plotBaseY - h01 * plotH;
      };

      ctx2d.beginPath();
      ctx2d.moveTo(plotX0, plotBaseY);
      const steps = 48;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        ctx2d.lineTo(plotX0 + t * plotW, sampleElevY(t));
      }
      ctx2d.lineTo(plotX0 + plotW, plotBaseY);
      ctx2d.closePath();
      const grad = ctx2d.createLinearGradient(0, plotTopY, 0, plotBaseY);
      grad.addColorStop(0, "rgba(134, 179, 86, 0.56)");
      grad.addColorStop(1, "rgba(45, 76, 46, 0.30)");
      ctx2d.fillStyle = grad;
      ctx2d.fill();

      ctx2d.strokeStyle = "#e2e8f0";
      ctx2d.lineWidth = 3.2;
      ctx2d.beginPath();
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const px = plotX0 + t * plotW;
        const py = sampleElevY(t);
        if (s === 0) ctx2d.moveTo(px, py);
        else ctx2d.lineTo(px, py);
      }
      ctx2d.stroke();

      const hills = w.hills && w.hills.length > 0 ? w.hills : ["HILL 1", "HILL 2", "HILL 3"];
      ctx2d.font = `800 ${isPortrait ? 18 : 15}px "${theme.fontFamily}", sans-serif`;
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "bottom";
      for (let hi = 0; hi < hills.length; hi += 1) {
        const hu = (hi + 0.5) / hills.length;
        const hx = plotX0 + hu * plotW;
        ctx2d.fillStyle = "rgba(248, 250, 252, 0.88)";
        ctx2d.fillText(hills[hi]!, hx, cardY + cardH - 6);
      }

      const tracks = w.tracks ?? [];
      const pinPositions = tracks.map((tr) => {
        const p01 = tr.progressStart01 + (tr.progressEnd01 - tr.progressStart01) * smoothU;
        return { tr, px: plotX0 + p01 * plotW, py: sampleElevY(p01) };
      });
      for (let ti = 0; ti < pinPositions.length; ti += 1) {
        const { tr, px, py } = pinPositions[ti]!;
        ctx2d.fillStyle = tr.colorHex;
        ctx2d.strokeStyle = "#ffffff";
        ctx2d.lineWidth = 3;
        ctx2d.beginPath();
        ctx2d.arc(px, py - 8, isPortrait ? 13 : 11, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.stroke();

        if (tr.label) {
          let labelX = px;
          const other = pinPositions.find((p, oi) => oi !== ti && Math.abs(p.px - px) < 92);
          if (other) {
            labelX += px <= other.px ? -30 : 30;
          }
          ctx2d.fillStyle = "#ffffff";
          ctx2d.font = `900 ${isPortrait ? 15 : 13}px "${theme.fontFamily}", sans-serif`;
          ctx2d.textAlign = "center";
          ctx2d.textBaseline = "bottom";
          ctx2d.fillText(tr.label, labelX, py - 24);
        }
      }
    } else if (w.kind === "hero_stage_pill") {
      const text = (w.title ?? "STAGE").toUpperCase();
      const fontPx = isPortrait ? 44 : 38;
      ctx2d.font = `900 ${fontPx}px "${theme.fontFamily}", sans-serif`;
      const tw = ctx2d.measureText(text).width;
      const pw = Math.min(maxW, Math.ceil(tw + 64));
      const ph = fontPx + 28;
      const px =
        w.position === "top_left"
          ? spec.safeContentLeftPx
          : w.position === "top_right"
            ? spec.safeContentRightPx - pw
            : Math.round(centerX - pw * 0.5);
      const py = w.position === "center_top" ? topSafeY + 138 : topSafeY;

      ctx2d.translate(px + pw * 0.5, py + ph * 0.5);
      ctx2d.scale(popScale, popScale);
      ctx2d.translate(-(px + pw * 0.5), -(py + ph * 0.5));

      ctx2d.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx2d.strokeStyle = w.accentHex ?? "#fbbf24";
      ctx2d.lineWidth = 5;
      ctx2d.beginPath();
      ctx2d.roundRect(px, py, pw, ph, ph * 0.5);
      ctx2d.fill();
      ctx2d.stroke();

      ctx2d.fillStyle = "#ffffff";
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "middle";
      ctx2d.fillText(text, px + pw * 0.5, py + ph * 0.5 + 1);
    } else if (w.kind === "gauge_meter") {
      const val =
        (w.valueStart01 ?? 0.2) + ((w.valueEnd01 ?? 0.9) - (w.valueStart01 ?? 0.2)) * smoothU;
      const cardW = Math.min(maxW, isPortrait ? 440 : 340);
      const cardH = 92;
      const px =
        w.position === "top_right"
          ? spec.safeContentRightPx - cardW
          : w.position === "top_center"
            ? Math.round(centerX - cardW * 0.5)
            : spec.safeContentLeftPx;
      const py = topSafeY;

      ctx2d.translate(px + cardW * 0.5, py + cardH * 0.5);
      ctx2d.scale(popScale, popScale);
      ctx2d.translate(-(px + cardW * 0.5), -(py + cardH * 0.5));

      ctx2d.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx2d.strokeStyle = w.accentHex ?? "#38bdf8";
      ctx2d.lineWidth = 3;
      ctx2d.beginPath();
      ctx2d.roundRect(px, py, cardW, cardH, 14);
      ctx2d.fill();
      ctx2d.stroke();

      const pct = Math.round(val * 100);
      ctx2d.fillStyle = "#f8fafc";
      ctx2d.font = `800 20px "${theme.fontFamily}", sans-serif`;
      ctx2d.textAlign = "left";
      ctx2d.textBaseline = "top";
      ctx2d.fillText((w.title ?? "GRIP").toUpperCase(), px + 18, py + 14);
      ctx2d.textAlign = "right";
      ctx2d.fillStyle = w.accentHex ?? "#fde047";
      ctx2d.fillText(`${pct}${w.unit ?? "%"}`, px + cardW - 18, py + 14);

      const barX = px + 18;
      const barY = py + 52;
      const barW = cardW - 36;
      ctx2d.fillStyle = "rgba(255,255,255,0.16)";
      ctx2d.beginPath();
      ctx2d.roundRect(barX, barY, barW, 20, 10);
      ctx2d.fill();

      ctx2d.fillStyle = w.accentHex ?? "#22c55e";
      ctx2d.beginPath();
      ctx2d.roundRect(barX, barY, Math.max(12, barW * Math.max(0, Math.min(1, val))), 20, 10);
      ctx2d.fill();
    } else if (w.kind === "versus_bar") {
      const ratio =
        (w.valueStart01 ?? 0.5) + ((w.valueEnd01 ?? 0.82) - (w.valueStart01 ?? 0.5)) * smoothU;
      const cardW = Math.min(maxW, isPortrait ? 680 : 540);
      const cardH = 82;
      const px = Math.round(centerX - cardW * 0.5);
      const py = topSafeY;

      ctx2d.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx2d.strokeStyle = "#e2e8f0";
      ctx2d.lineWidth = 2.5;
      ctx2d.beginPath();
      ctx2d.roundRect(px, py, cardW, cardH, 14);
      ctx2d.fill();
      ctx2d.stroke();

      ctx2d.font = `800 18px "${theme.fontFamily}", sans-serif`;
      ctx2d.textBaseline = "top";
      ctx2d.textAlign = "left";
      ctx2d.fillStyle = w.leftColorHex ?? "#38bdf8";
      ctx2d.fillText(w.leftLabel ?? "BLUE", px + 18, py + 12);
      ctx2d.textAlign = "right";
      ctx2d.fillStyle = w.rightColorHex ?? "#ef4444";
      ctx2d.fillText(w.rightLabel ?? "RED", px + cardW - 18, py + 12);

      const barX = px + 18;
      const barY = py + 44;
      const barW = cardW - 36;
      const splitW = Math.max(16, Math.min(barW - 16, barW * ratio));
      ctx2d.fillStyle = w.leftColorHex ?? "#38bdf8";
      ctx2d.beginPath();
      ctx2d.roundRect(barX, barY, splitW, 20, [10, 0, 0, 10]);
      ctx2d.fill();
      ctx2d.fillStyle = w.rightColorHex ?? "#ef4444";
      ctx2d.beginPath();
      ctx2d.roundRect(barX + splitW, barY, barW - splitW, 20, [0, 10, 10, 0]);
      ctx2d.fill();
    } else if (w.kind === "floating_counter") {
      const anchorX = (w.screenAnchor?.[0] ?? 0.5) * spec.widthPx;
      const anchorY = (w.screenAnchor?.[1] ?? 0.34) * spec.heightPx - smoothU * 48;
      const fontPx = isPortrait ? 58 : 50;
      ctx2d.font = `900 ${fontPx}px "${theme.fontFamily}", sans-serif`;
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "middle";
      ctx2d.lineJoin = "round";
      ctx2d.lineWidth = 10;
      ctx2d.strokeStyle = "#0b1120";
      ctx2d.translate(anchorX, anchorY);
      ctx2d.scale(popScale, popScale);
      const txt = w.counterText ?? w.title ?? "+1";
      ctx2d.strokeText(txt, 0, 0);
      ctx2d.fillStyle = w.accentHex ?? "#fde047";
      ctx2d.fillText(txt, 0, 0);
    }

    ctx2d.restore();
  }
}

/**
 * Draws the active kinetic caption pill + active `hudOverlays` + animated `infographicWidgets` at `timeSec`
 * ONLY when visual HUD state changes, returning `didRedraw = true` when the GPU texture needs upload.
 */
export function renderHudCanvasAt(options: {
  ctx2d: CanvasRenderingContext2D;
  widthPx: number;
  heightPx: number;
  chunks: readonly CaptionPillChunk[];
  overlays?: readonly ResolvedHudOverlayItem[];
  infographicWidgets?: readonly ResolvedInfographicHudItem[];
  sceneTransition?: {
    kind: "cut" | "crossfade" | "whip_pan" | "flash_cut";
    progress01: number;
  };
  theme: CaptionThemeConfig;
  canvasFormat: SceneDocumentV1["canvasFormat"];
  captionStyle?: SceneDocumentV1["captionStyle"];
  styleId?: string;
  timeSec: number;
  previousStateKey?: string;
  /** Brand Kit caption preset and watermark. */
  brand?: BrandOverlaySpec;
  /** Film length, for watermarks shown only at the start or end. */
  durationSec?: number;
  /** A point-of-view frame over the picture (binoculars, keyhole, scope, viewfinder). */
  cameraMask?: CameraMaskKind;
  /** A cut being made with an effect (flash, time jump). */
  cutTransition?: CutTransitionState;
}): { stateKey: string; didRedraw: boolean } {
  const {
    ctx2d,
    widthPx,
    heightPx,
    chunks,
    overlays = [],
    infographicWidgets = [],
    sceneTransition,
    theme,
    canvasFormat,
    captionStyle = "auto",
    styleId,
    timeSec,
    previousStateKey,
    brand,
    durationSec = 0,
    cameraMask,
    cutTransition,
  } = options;
  const cinematicKey = cinematicHudKey(cameraMask, cutTransition, timeSec);
  const hasCinematic = cameraMask !== undefined || cutTransitionVisible(cutTransition);
  const preset = brand?.caption;
  const mark = brand?.watermark;

  const resolvedCaptionMode: "cinema_clean" | "karaoke_pill" | "none" =
    captionStyle === "none"
      ? "none"
      : captionStyle === "cinema_clean" ||
          (captionStyle === "auto" && styleId === "cinema-3d" && canvasFormat === "16:9")
        ? "cinema_clean"
        : "karaoke_pill";

  const hasVisualTransition =
    sceneTransition !== undefined &&
    (sceneTransition.kind === "crossfade" || sceneTransition.kind === "flash_cut") &&
    sceneTransition.progress01 < 0.995;
  const transitionKey = hasVisualTransition
    ? `tx:${sceneTransition.kind}:${Math.round(sceneTransition.progress01 * 60)}`
    : "tx:none";

  const active =
    resolvedCaptionMode === "none" || brand?.hideCaptions
      ? undefined
      : chunks.find((c) => timeSec >= c.startSec - 0.02 && timeSec <= c.endSec + 0.08);
  const activeOverlays = overlays.filter((o) => timeSec >= o.startSec && timeSec <= o.endSec);
  const overlayStatePart =
    activeOverlays.length === 0
      ? "ov:none"
      : activeOverlays
          .map((o) => {
            // Quantize pop-in/fade window to 60fps steps; steady mid-hold shares a single cached frame key!
            const el = timeSec - o.startSec;
            const rem = o.endSec - timeSec;
            const phase =
              el < 0.36
                ? `in${Math.round(el * 60)}`
                : rem < 0.22
                  ? `out${Math.round(rem * 60)}`
                  : "hold";
            const normKey = o.targetScreenNorm
              ? `${Math.round(o.targetScreenNorm[0] * 100)},${Math.round(o.targetScreenNorm[1] * 100)}`
              : "-";
            return `${o.id}@${phase}@${normKey}`;
          })
          .join("|");

  const activeInfographics = infographicWidgets.filter(
    (w) => timeSec >= w.startSec && timeSec <= w.endSec,
  );
  const infoStatePart =
    activeInfographics.length === 0
      ? "inf:none"
      : activeInfographics
          .map((w) => `${w.widget.id}@${Math.round((timeSec - w.startSec) * 60)}`)
          .join("|");

  const markVisible = mark !== undefined && isWatermarkVisible(mark, timeSec, durationSec);
  const markOverlaps = (box: CaptionPillChunk["boundingBoxPx"] | undefined) => markVisible && mark!.captionAware && box !== undefined;
  const drawMark = (box: CaptionPillChunk["boundingBoxPx"] | undefined) => {
    if (markVisible) drawWatermark(ctx2d, mark!, getCanvasSafeZoneSpec(canvasFormat), box);
  };

  if (!active && activeOverlays.length === 0 && activeInfographics.length === 0 && !hasVisualTransition && !hasCinematic) {
    const emptyKey = `empty:${theme.fontFamily}:${widthPx}x${heightPx}:${watermarkStateKey(mark, markVisible, false)}`;
    if (previousStateKey === emptyKey) {
      return { stateKey: emptyKey, didRedraw: false };
    }
    ctx2d.clearRect(0, 0, widthPx, heightPx);
    drawMark(undefined);
    return { stateKey: emptyKey, didRedraw: true };
  }

  const activeWord = active
    ? (active.words.find((w) => timeSec >= w.startSec && timeSec <= w.endSec) ??
      active.words[active.words.length - 1])
    : undefined;
  const wordPopFrame =
    (preset ? preset.pop : resolvedCaptionMode === "cinema_clean") && activeWord
      ? Math.min(10, Math.max(0, Math.floor((timeSec - activeWord.startSec) * 60)))
      : 10;
  const stateKey = `${resolvedCaptionMode}:${active?.boundingBoxPx.id ?? "no-cap"}:${activeWord?.index ?? -1}:${wordPopFrame}:${overlayStatePart}:${infoStatePart}:${transitionKey}:${cinematicKey}:${theme.fontFamily}:${theme.pillBgCss}:${theme.activeWordAccentCss}:${widthPx}x${heightPx}:${captionPresetStateKey(preset)}:${watermarkStateKey(mark, markVisible, markOverlaps(active?.boundingBoxPx))}`;
  if (previousStateKey === stateKey) {
    return { stateKey, didRedraw: false };
  }

  ctx2d.clearRect(0, 0, widthPx, heightPx);

  if (hasVisualTransition && sceneTransition) {
    const u = Math.max(0, Math.min(1, sceneTransition.progress01));
    const eased = u * u * (3 - 2 * u);
    ctx2d.save();
    if (sceneTransition.kind === "flash_cut") {
      const alpha = Math.pow(1 - eased, 1.8) * 0.44;
      ctx2d.fillStyle = `rgba(255, 250, 240, ${alpha.toFixed(3)})`;
    } else {
      const alpha = (1 - eased) * 0.48;
      ctx2d.fillStyle = `rgba(14, 18, 28, ${alpha.toFixed(3)})`;
    }
    ctx2d.fillRect(0, 0, widthPx, heightPx);
    ctx2d.restore();
  }

  if (cameraMask) drawCameraMask(ctx2d, widthPx, heightPx, cameraMask, timeSec);
  if (cutTransitionVisible(cutTransition)) drawCutTransition(ctx2d, widthPx, heightPx, cutTransition);

  const spec = getCanvasSafeZoneSpec(canvasFormat);

  if (activeInfographics.length > 0) {
    drawActiveInfographicWidgets(ctx2d, activeInfographics, spec, theme, timeSec);
  }

  if (activeOverlays.length > 0) {
    drawActiveHudOverlays(ctx2d, activeOverlays, spec, theme, timeSec);
  }

  if (!active) {
    drawMark(undefined);
    return { stateKey, didRedraw: true };
  }

  if (preset) {
    drawPresetCaption(ctx2d, active, activeWord, preset, canvasFormat, timeSec);
    drawMark(active.boundingBoxPx);
    return { stateKey, didRedraw: true };
  }

  const fontSizePx =
    resolvedCaptionMode === "cinema_clean"
      ? canvasFormat === "16:9"
        ? 52
        : 58
      : canvasFormat === "16:9"
        ? 46
        : 52;
  const lineHeightPx = Math.round(fontSizePx * 1.24);
  const box = active.boundingBoxPx;

  ctx2d.save();
  if (resolvedCaptionMode === "karaoke_pill") {
    // Rounded pill background
    ctx2d.fillStyle = theme.pillBgCss;
    ctx2d.strokeStyle = theme.pillBorderCss;
    ctx2d.lineWidth = 2.5;
    ctx2d.beginPath();
    ctx2d.roundRect(box.x, box.y, box.width, box.height, theme.borderRadiusPx);
    ctx2d.fill();
    ctx2d.stroke();
  }

  // reference-short bold extra-black 1–3 word pop-captions (thick dark comic ink outline + bouncy gold active word!)
  ctx2d.font = `${resolvedCaptionMode === "cinema_clean" ? 900 : 700} ${fontSizePx}px "${theme.fontFamily}", sans-serif`;
  ctx2d.textBaseline = "middle";
  if (resolvedCaptionMode === "cinema_clean") {
    ctx2d.lineJoin = "round";
    ctx2d.miterLimit = 2;
    ctx2d.strokeStyle = "#0b1120";
    ctx2d.lineWidth = canvasFormat === "16:9" ? 11 : 12;
    ctx2d.shadowColor = "rgba(8, 12, 20, 0.72)";
    ctx2d.shadowBlur = 12;
    ctx2d.shadowOffsetX = 0;
    ctx2d.shadowOffsetY = 4;
  }

  let wordPtr = 0;
  for (let lineIdx = 0; lineIdx < active.lines.length; lineIdx += 1) {
    const lineStr = active.lines[lineIdx]!;
    const explicitSlice = active.lineWords?.[lineIdx];
    let lineSlice: WordTimingUnit[];
    if (explicitSlice) {
      lineSlice = explicitSlice;
    } else {
      const lineWordsCount = lineStr.split(/\s+/).length;
      lineSlice = active.words.slice(wordPtr, wordPtr + lineWordsCount);
      wordPtr += lineWordsCount;
    }

    const totalLineW = ctx2d.measureText(lineStr).width;
    const safeCenterX = (spec.safeContentLeftPx + spec.safeContentRightPx) * 0.5;
    let drawX =
      resolvedCaptionMode === "cinema_clean"
        ? safeCenterX - totalLineW * 0.5
        : box.x + (box.width - totalLineW) * 0.5;
    const drawY = box.y + 20 + lineHeightPx * (lineIdx + 0.5);

    for (let wi = 0; wi < lineSlice.length; wi += 1) {
      const unit = lineSlice[wi]!;
      const tokenStr = wi < lineSlice.length - 1 ? `${unit.display} ` : unit.display;
      const tokW = ctx2d.measureText(tokenStr).width;
      const isAct = unit === activeWord;
      if (resolvedCaptionMode === "cinema_clean") {
        const popSc = isAct ? 1 + (evaluateHudSpringPop(Math.max(0, timeSec - unit.startSec), 0.16) - 1) * 0.14 + 0.05 : 1.0;
        ctx2d.save();
        ctx2d.translate(drawX + tokW * 0.5, drawY);
        ctx2d.scale(popSc, popSc);
        ctx2d.strokeText(tokenStr, -tokW * 0.5, 0);
        ctx2d.fillStyle = isAct ? "#fde047" : "#ffffff";
        ctx2d.fillText(tokenStr, -tokW * 0.5, 0);
        ctx2d.restore();
      } else {
        ctx2d.fillStyle = isAct ? theme.activeWordAccentCss : theme.textCss;
        ctx2d.fillText(tokenStr, drawX, drawY);
      }
      drawX += tokW;
    }
  }

  ctx2d.restore();
  drawMark(active.boundingBoxPx);
  return { stateKey, didRedraw: true };
}
