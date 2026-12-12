import type { PropDecalSpec } from "@mehan-studio/schema";
import { kitTextPanel } from "../registries/nounKit/index.js";

/**
 * In-world text: a prop named with the words it carries ("a sign saying 'Welcome'", "papan
 * bertuliskan 'Selamat Datang'") is the thing plus its words. The thing is resolved by its name
 * alone; the words go on its text panel (a sign's board, a screen) as a decal.
 */

// Words that introduce the text ("saying", "bertuliskan"), with an optional "the words".
const MARKER =
  /\s*(?:,\s*)?(?:(?:that|which)\s+(?:says|reads)|saying|reading|which\s+say|labell?ed|marked|written|with\s+(?:the\s+)?(?:words?|text|writing)|bertuliskan|bertulisan|bertulis|berbunyi|dengan\s+tulisan|tulisan|bertajuk)\s*:?\s*$/i;
// A quoted run: straight or curly double quotes, or single quotes that open after a space.
const QUOTED = /(?:"([^"]{1,200})"|“([^”]{1,200})”|(?:^|\s)['‘]([^'’]{1,200})['’](?=$|[\s.,!?;:]))/;
// Unquoted text after a marker runs to the end of the name.
const MARKER_TAIL =
  /\s+(?:(?:that|which)\s+(?:says|reads)|saying|reading|bertuliskan|bertulisan|berbunyi|dengan\s+tulisan)\s*:?\s+(.+)$/i;

const MAX_TEXT = 64;

export interface InWorldTextSplit {
  /** The thing's name without its words. */
  name: string;
  /** The words it carries, when it carries any. */
  text?: string;
  /** The words were longer than a decal holds and were shortened. */
  truncated?: boolean;
}

export function splitInWorldText(raw: string): InWorldTextSplit {
  let name = raw;
  let text: string | undefined;
  const q = QUOTED.exec(raw);
  if (q) {
    text = (q[1] ?? q[2] ?? q[3] ?? "").trim();
    const before = raw.slice(0, q.index).replace(MARKER, "");
    const after = raw.slice(q.index + q[0].length);
    name = `${before} ${after}`;
  } else {
    const m = MARKER_TAIL.exec(raw);
    if (m) {
      text = m[1]!.trim().replace(/[.!]+$/, "");
      name = raw.slice(0, m.index);
    }
  }
  name = name.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").replace(/[\s,:-]+$/, "").trim();
  if (!text || !name) return { name: raw.trim() };
  if (text.length > MAX_TEXT) return { name, text: `${text.slice(0, MAX_TEXT - 1).trimEnd()}…`, truncated: true };
  return { name, text };
}

/** Things whose whole point is to carry words: shown on a signboard when their model has no panel. */
export const SIGN_LIKE =
  /\b(sign|signs|signboard|board|placard|plaque|banner|poster|billboard|notice|label|nameplate|papan|plang|spanduk|baliho|poster|plakat|label|pengumuman)\b/i;

// The plaque texture is 640 × 192 px: the decal keeps that shape inside the panel.
const PLAQUE_ASPECT = 640 / 192;

/** The decal that puts `text` on a kit model's text panel, or null when the model has none. */
export function textDecalFor(assetId: string, text: string): PropDecalSpec | null {
  const panel = kitTextPanel(assetId);
  if (!panel) return null;
  const [w, h] = panel.size;
  const heightM = Math.min(h * 0.86, (w * 0.92) / PLAQUE_ASPECT);
  return {
    text,
    position: [panel.at[0], panel.at[1], panel.at[2] + 0.004],
    rotationDeg: [0, 0, 0],
    widthM: heightM * PLAQUE_ASPECT,
    heightM,
    textHex: panel.ink ?? 0x2a241c,
  };
}
