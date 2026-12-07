import type {
  EpisodeWordMap,
  SceneDocumentV1,
  WordTimingUnit,
} from "@mehan-studio/schema";
import type { CaptionThemeConfig } from "@mehan-studio/styles";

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
  boundingBoxPx: RectPx;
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
        captionAnchorY: 850,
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
  fontFamily: CaptionThemeConfig["fontFamily"],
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
  fontFamily?: CaptionThemeConfig["fontFamily"];
  fontSizePx?: number;
  maxWordsPerPill?: number;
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

  const wrapWordsIntoLines = (words: WordTimingUnit[]): { lines: string[]; maxLinePx: number } => {
    const lines: string[] = [];
    let currentLine = "";
    let maxLinePx = 0;

    for (const w of words) {
      const candidate = currentLine ? `${currentLine} ${w.display}` : w.display;
      const width = estimateTextWidthPx(candidate, fontSizePx, fontFamily, options.measureTextPx);
      if (currentLine && width > maxInnerTextWidth) {
        const curWidth = estimateTextWidthPx(currentLine, fontSizePx, fontFamily, options.measureTextPx);
        if (curWidth > maxLinePx) maxLinePx = curWidth;
        lines.push(currentLine);
        currentLine = w.display;
      } else {
        currentLine = candidate;
      }
    }
    if (currentLine) {
      const curWidth = estimateTextWidthPx(currentLine, fontSizePx, fontFamily, options.measureTextPx);
      if (curWidth > maxLinePx) maxLinePx = curWidth;
      lines.push(currentLine);
    }
    return { lines, maxLinePx };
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
      const pillY = Math.round(spec.captionAnchorY - pillHeight * 0.5);

      chunks.push({
        beatId: beat.beatId,
        startSec: group[0]!.startSec,
        endSec: group[group.length - 1]!.endSec,
        words: group,
        lines: wrapped.lines,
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

/**
 * Draws the active kinetic caption pill at `timeSec` onto a 2D HUD canvas ONLY when the active
 * pill or highlighted word changes, returning `didRedraw = true` when the GPU texture needs upload.
 */
export function renderHudCanvasAt(options: {
  ctx2d: CanvasRenderingContext2D;
  widthPx: number;
  heightPx: number;
  chunks: readonly CaptionPillChunk[];
  theme: CaptionThemeConfig;
  canvasFormat: SceneDocumentV1["canvasFormat"];
  timeSec: number;
  previousStateKey?: string;
}): { stateKey: string; didRedraw: boolean } {
  const { ctx2d, widthPx, heightPx, chunks, theme, canvasFormat, timeSec, previousStateKey } = options;

  const active = chunks.find(
    (c) => timeSec >= c.startSec - 0.02 && timeSec <= c.endSec + 0.08,
  );
  if (!active) {
    const emptyKey = `empty:${theme.fontFamily}:${widthPx}x${heightPx}`;
    if (previousStateKey === emptyKey) {
      return { stateKey: emptyKey, didRedraw: false };
    }
    ctx2d.clearRect(0, 0, widthPx, heightPx);
    return { stateKey: emptyKey, didRedraw: true };
  }

  const activeWord =
    active.words.find((w) => timeSec >= w.startSec && timeSec <= w.endSec) ??
    active.words[active.words.length - 1];
  const stateKey = `${active.boundingBoxPx.id}:${activeWord?.index ?? -1}:${theme.fontFamily}:${theme.pillBgCss}:${theme.activeWordAccentCss}:${widthPx}x${heightPx}`;
  if (previousStateKey === stateKey) {
    return { stateKey, didRedraw: false };
  }

  ctx2d.clearRect(0, 0, widthPx, heightPx);

  const fontSizePx = canvasFormat === "16:9" ? 46 : 52;
  const lineHeightPx = Math.round(fontSizePx * 1.24);
  const box = active.boundingBoxPx;

  // Rounded pill background
  ctx2d.save();
  ctx2d.fillStyle = theme.pillBgCss;
  ctx2d.strokeStyle = theme.pillBorderCss;
  ctx2d.lineWidth = 2.5;
  ctx2d.beginPath();
  ctx2d.roundRect(box.x, box.y, box.width, box.height, theme.borderRadiusPx);
  ctx2d.fill();
  ctx2d.stroke();

  // Active word highlight + clean line rendering
  ctx2d.font = `700 ${fontSizePx}px "${theme.fontFamily}", sans-serif`;
  ctx2d.textBaseline = "middle";

  let wordPtr = 0;
  for (let lineIdx = 0; lineIdx < active.lines.length; lineIdx += 1) {
    const lineStr = active.lines[lineIdx]!;
    const lineWordsCount = lineStr.split(/\s+/).length;
    const lineSlice = active.words.slice(wordPtr, wordPtr + lineWordsCount);
    wordPtr += lineWordsCount;

    const totalLineW = ctx2d.measureText(lineStr).width;
    let drawX = box.x + (box.width - totalLineW) * 0.5;
    const drawY = box.y + 20 + lineHeightPx * (lineIdx + 0.5);

    for (let wi = 0; wi < lineSlice.length; wi += 1) {
      const unit = lineSlice[wi]!;
      const tokenStr = wi < lineSlice.length - 1 ? `${unit.display} ` : unit.display;
      ctx2d.fillStyle = unit === activeWord ? theme.activeWordAccentCss : theme.textCss;
      ctx2d.fillText(tokenStr, drawX, drawY);
      drawX += ctx2d.measureText(tokenStr).width;
    }
  }

  ctx2d.restore();
  return { stateKey, didRedraw: true };
}
