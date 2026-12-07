import { parseDualTokenScript, type SceneDocumentV1 } from "@mehan-studio/schema";

/**
 * Exact 115-symbol `Kokoro-82M-v1.0-ONNX` (`Apache-2.0`) phoneme & punctuation vocabulary.
 * Embedded statically so zero `tokenizer.json` network roundtrip or `GPL` `espeak-ng` WASM is ever needed.
 */
export const KOKORO_VOCAB: Readonly<Record<string, number>> = {
  $: 0,
  ";": 1,
  ":": 2,
  ",": 3,
  ".": 4,
  "!": 5,
  "?": 6,
  "—": 9,
  "…": 10,
  '"': 11,
  "(": 12,
  ")": 13,
  "“": 14,
  "”": 15,
  " ": 16,
  "\u0303": 17,
  ʣ: 18,
  ʥ: 19,
  ʦ: 20,
  ʨ: 21,
  ᵝ: 22,
  ꭧ: 23,
  A: 24,
  I: 25,
  O: 31,
  Q: 33,
  S: 35,
  T: 36,
  W: 39,
  Y: 41,
  ᵊ: 42,
  a: 43,
  b: 44,
  c: 45,
  d: 46,
  e: 47,
  f: 48,
  h: 50,
  i: 51,
  j: 52,
  k: 53,
  l: 54,
  m: 55,
  n: 56,
  o: 57,
  p: 58,
  q: 59,
  r: 60,
  s: 61,
  t: 62,
  u: 63,
  v: 64,
  w: 65,
  x: 66,
  y: 67,
  z: 68,
  ɑ: 69,
  ɐ: 70,
  ɒ: 71,
  æ: 72,
  β: 75,
  ɔ: 76,
  ɕ: 77,
  ç: 78,
  ɖ: 80,
  ð: 81,
  ʤ: 82,
  ə: 83,
  ɚ: 85,
  ɛ: 86,
  ɜ: 87,
  ɟ: 90,
  ɡ: 92,
  ɥ: 99,
  ɨ: 101,
  ɪ: 102,
  ʝ: 103,
  ɯ: 110,
  ɰ: 111,
  ŋ: 112,
  ɳ: 113,
  ɲ: 114,
  ɴ: 115,
  ø: 116,
  ɸ: 118,
  θ: 119,
  œ: 120,
  ɹ: 123,
  ɾ: 125,
  ɻ: 126,
  ʁ: 128,
  ɽ: 129,
  ʂ: 130,
  ʃ: 131,
  ʈ: 132,
  ʧ: 133,
  ʊ: 135,
  ʋ: 136,
  ʌ: 138,
  ɣ: 139,
  ɤ: 140,
  χ: 142,
  ʎ: 143,
  ʒ: 147,
  ʔ: 148,
  "ˈ": 156,
  "ˌ": 157,
  "ː": 158,
  ʰ: 162,
  ʲ: 164,
  "↓": 169,
  "→": 171,
  "↗": 172,
  "↘": 173,
  ᵻ: 177,
};

export type KokoroVoiceId =
  | "af_heart"
  | "bf_emma"
  | "am_adam"
  | "am_michael"
  | "am_fenrir"
  | "bm_george";

export const KOKORO_VOICES: readonly {
  id: KokoroVoiceId;
  labelEn: string;
  labelId: string;
  role: "narrator" | "actor";
}[] = [
  { id: "af_heart", labelEn: "Heart (Warm Documentary Narrator)", labelId: "Heart (Narator Dokumenter Hangat)", role: "narrator" },
  { id: "bf_emma", labelEn: "Emma (Storybook British Narrator)", labelId: "Emma (Narator Buku Cerita)", role: "narrator" },
  { id: "bm_george", labelEn: "George (Scholarly Scientist)", labelId: "George (Ilmuwan Klasik)", role: "actor" },
  { id: "am_michael", labelEn: "Michael (Modern Creator Host)", labelId: "Michael (Host Kreator Modern)", role: "actor" },
  { id: "am_fenrir", labelEn: "Fenrir (Physics & Telemetry Host)", labelId: "Fenrir (Host Fisika & Teknik)", role: "actor" },
  { id: "am_adam", labelEn: "Adam (Deep Cinema Voice)", labelId: "Adam (Suara Sinema Dalam)", role: "actor" },
];

/**
 * Picks distinct, expressive character vs narrator voices automatically so 2-beat dialogues
 * sound like a real cast + documentary narrator rather than a single monotone voice.
 */
export function selectKokoroVoiceForBeat(
  scene: Pick<SceneDocumentV1, "styleId" | "cast">,
  beat: Pick<SceneDocumentV1["beats"][number], "speaker">,
  beatIndex = 0,
): KokoroVoiceId {
  if (beat.speaker === "narrator") {
    return scene.styleId === "ink-storybook" ? "bf_emma" : "af_heart";
  }

  const actorId = beat.speaker.startsWith("actor:")
    ? beat.speaker.slice("actor:".length)
    : undefined;
  const castIdx = actorId ? scene.cast.findIndex((c) => c.id === actorId) : 0;
  const actor = castIdx >= 0 ? scene.cast[castIdx] : scene.cast[0];

  const explicit = actor?.voiceProfileId;
  if (explicit === "kokoro-af-heart" || explicit === "af_heart") return "af_heart";
  if (explicit === "kokoro-bf-emma" || explicit === "bf_emma") return "bf_emma";
  if (explicit === "kokoro-am-adam" || explicit === "am_adam") return "am_adam";
  if (explicit === "kokoro-am-michael" || explicit === "am_michael") return "am_michael";
  if (explicit === "kokoro-am-fenrir" || explicit === "am_fenrir") return "am_fenrir";
  if (explicit === "kokoro-bm-george" || explicit === "bm_george") return "bm_george";

  const costume = actor?.costumeId ?? "";
  if (costume === "lab-coat-1940" || costume === "scholar-suit") return "bm_george";
  if (costume === "casual-hoodie") return "am_michael";
  if (costume === "crash-test-suit" || costume === "tactical-jacket" || costume === "street-driver") {
    return "am_fenrir";
  }
  return (castIdx > 0 ? castIdx : beatIndex) % 2 === 1 ? "am_adam" : "am_michael";
}

let cachedCmuDict: Record<string, string> | null = null;

async function getCmuDict(): Promise<Record<string, string>> {
  if (cachedCmuDict) return cachedCmuDict;
  try {
    const mod = (await import("cmu-pronouncing-dictionary")) as {
      dictionary?: Record<string, string>;
      default?: { dictionary?: Record<string, string> } | Record<string, string>;
    };
    const dict =
      mod.dictionary ??
      (mod.default && "dictionary" in mod.default
        ? (mod.default as { dictionary?: Record<string, string> }).dictionary
        : (mod.default as Record<string, string> | undefined));
    cachedCmuDict = dict ?? {};
  } catch {
    cachedCmuDict = {};
  }
  return cachedCmuDict;
}

const CUSTOM_DOMAIN_IPA_EN: Readonly<Record<string, string>> = {
  hevesy: "hˈɛvəsi",
  de: "də",
  nobel: "nObˈɛl",
  galileo: "ɡˌæləlˈAO",
  archimedes: "ˌɑɹkəmˈidiz",
  aristotle: "ˈæɹəstˌɑtəl",
  aqua: "ˈɑkwə",
  regia: "ɹˈiʤiə",
  faraday: "fˈæɹədˌA",
  mariana: "mˌɛɹiˈɑnə",
  escapement: "ɪskˈApmənt",
  newton: "nˈutən",
  gta: "ʤˈi tˈi ˈA",
  km: "kɪlˈɑmətɚz",
  mm: "mˈɪləmˌitɚ",
};

const UNSTRESSED_FUNCTION_WORDS_EN: Readonly<Record<string, string>> = {
  a: "ə",
  an: "ən",
  the: "ðə",
  in: "ɪn",
  on: "ɑn",
  at: "æt",
  to: "tə",
  of: "əv",
  for: "fɔɹ",
  and: "ænd",
  or: "ɔɹ",
  by: "bI",
  with: "wɪð",
  from: "fɹʌm",
  as: "æz",
  into: "ˈɪntu",
  inside: "ɪnsˈId",
};

const ARPABET_TO_KOKORO: Readonly<Record<string, string>> = {
  AA: "ɑ",
  AE: "æ",
  AH: "ʌ",
  AO: "ɔ",
  AW: "W",
  AY: "I",
  B: "b",
  CH: "ʧ",
  D: "d",
  DH: "ð",
  EH: "ɛ",
  ER: "ɜɹ",
  EY: "A",
  F: "f",
  G: "ɡ",
  HH: "h",
  IH: "ɪ",
  IY: "i",
  JH: "ʤ",
  K: "k",
  L: "l",
  M: "m",
  N: "n",
  NG: "ŋ",
  OW: "O",
  OY: "Y",
  P: "p",
  R: "ɹ",
  S: "s",
  SH: "ʃ",
  T: "t",
  TH: "θ",
  UH: "ʊ",
  UW: "u",
  V: "v",
  W: "w",
  Y: "j",
  Z: "z",
  ZH: "ʒ",
};

function arpabetToKokoroIpa(arpabet: string): string {
  const parts = arpabet.trim().split(/\s+/);
  let out = "";
  for (let i = 0; i < parts.length; i += 1) {
    const raw = parts[i]!;
    const m = /^([A-Z]+)([012])?$/.exec(raw);
    if (!m) continue;
    const base = m[1]!;
    const stress = m[2];

    if (base === "AH" && stress === "0") {
      out += "ə";
      continue;
    }
    if (base === "ER" && stress === "0") {
      out += "ɚ";
      continue;
    }
    if (base === "IH" && stress === "0" && i >= parts.length - 2) {
      out += "ᵻ";
      continue;
    }

    const mapped = ARPABET_TO_KOKORO[base];
    if (!mapped) continue;

    if (stress === "1") {
      out += `ˈ${mapped}`;
    } else if (stress === "2") {
      out += `ˌ${mapped}`;
    } else {
      out += mapped;
    }
  }
  return out;
}

const EN_ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function intToWordsEn(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n < 20) return EN_ONES[n]!;
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? EN_TENS[t]! : `${EN_TENS[t]} ${EN_ONES[r]}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return r === 0 ? `${EN_ONES[h]} hundred` : `${EN_ONES[h]} hundred ${intToWordsEn(r)}`;
  }
  if (n < 1_000_000) {
    const th = Math.floor(n / 1000);
    const r = n % 1000;
    return r === 0 ? `${intToWordsEn(th)} thousand` : `${intToWordsEn(th)} thousand ${intToWordsEn(r)}`;
  }
  return String(n).split("").map((d) => EN_ONES[Number(d)] ?? d).join(" ");
}

const ID_DIGITS = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan"];

function intToWordsId(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n < 10) return ID_DIGITS[n]!;
  if (n === 10) return "sepuluh";
  if (n === 11) return "sebelas";
  if (n < 20) return `${ID_DIGITS[n - 10]} belas`;
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? `${ID_DIGITS[t]} puluh` : `${ID_DIGITS[t]} puluh ${ID_DIGITS[r]}`;
  }
  if (n === 100) return "seratus";
  if (n < 200) return `seratus ${intToWordsId(n - 100)}`;
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return r === 0 ? `${ID_DIGITS[h]} ratus` : `${ID_DIGITS[h]} ratus ${intToWordsId(r)}`;
  }
  if (n === 1000) return "seribu";
  if (n < 2000) return `seribu ${intToWordsId(n - 1000)}`;
  if (n < 1_000_000) {
    const th = Math.floor(n / 1000);
    const r = n % 1000;
    return r === 0 ? `${intToWordsId(th)} ribu` : `${intToWordsId(th)} ribu ${intToWordsId(r)}`;
  }
  return String(n).split("").map((d) => ID_DIGITS[Number(d)] ?? d).join(" ");
}

function normalizeSpokenNumbers(text: string, isId: boolean): string {
  return text
    .replace(/(\d+),(\d{3})\b/g, "$1$2")
    .replace(/\b(\d+)\.(\d+)\b/g, (_m, a: string, b: string) => {
      const left = isId ? intToWordsId(Number(a)) : intToWordsEn(Number(a));
      const right = b
        .split("")
        .map((d) => (isId ? ID_DIGITS[Number(d)] : EN_ONES[Number(d)]) ?? d)
        .join(" ");
      return isId ? `${left} koma ${right}` : `${left} point ${right}`;
    })
    .replace(/\b(\d+)\b/g, (_m, numStr: string) => {
      const val = Number(numStr);
      return isId ? intToWordsId(val) : intToWordsEn(val);
    })
    .replace(/%/g, isId ? " persen " : " percent ");
}

function fallbackRuleG2pEnglishWord(word: string): string {
  // Single-letter pronunciation (e.g. "B C" -> "bˈi sˈi")
  if (word.length === 1) {
    const letters: Record<string, string> = {
      a: "ˈA", b: "bˈi", c: "sˈi", d: "dˈi", e: "ˈi", f: "ˈɛf", g: "ʤˈi",
      h: "ˈAʧ", i: "ˈI", j: "ʤˈA", k: "kˈA", l: "ˈɛl", m: "ˈɛm", n: "ˈɛn",
      o: "ˈO", p: "pˈi", q: "kjˈu", r: "ˈɑɹ", s: "ˈɛs", t: "tˈi", u: "jˈu",
      v: "vˈi", w: "dˈʌbəljˌu", x: "ˈɛks", y: "wˈI", z: "zˈi",
    };
    return letters[word] ?? word;
  }

  let s = word.toLowerCase();
  s = s
    .replace(/tion\b/g, "ʃən")
    .replace(/sion\b/g, "ʒən")
    .replace(/ture\b/g, "ʧɚ")
    .replace(/igh/g, "I")
    .replace(/ph/g, "f")
    .replace(/sh/g, "ʃ")
    .replace(/ch/g, "ʧ")
    .replace(/th/g, "θ")
    .replace(/ng/g, "ŋ")
    .replace(/qu/g, "kw")
    .replace(/ck/g, "k")
    .replace(/ee|ea/g, "i")
    .replace(/oo/g, "u")
    .replace(/ou|ow/g, "W")
    .replace(/oi|oy/g, "Y")
    .replace(/ai|ay/g, "A")
    .replace(/oa/g, "O")
    .replace(/ar/g, "ɑɹ")
    .replace(/or/g, "ɔɹ")
    .replace(/er|ir|ur/g, "ɜɹ")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/g/g, "ɡ")
    .replace(/j/g, "ʤ")
    .replace(/r/g, "ɹ")
    .replace(/x/g, "ks")
    .replace(/y\b/g, "i")
    .replace(/y/g, "j")
    .replace(/a/g, "æ")
    .replace(/e\b/g, "")
    .replace(/e/g, "ɛ")
    .replace(/i/g, "ɪ")
    .replace(/o/g, "ɑ")
    .replace(/u/g, "ʌ");

  // Place primary stress before first vowel symbol
  return s.replace(/([AIOWYɑæʌɔɛɜiɪuʊəɚ])/, "ˈ$1");
}

function lookupEnglishWordIpa(rawWord: string, dict: Record<string, string>): string {
  const w = rawWord.toLowerCase().replace(/^'+|'+$/g, "");
  if (!w) return "";
  if (CUSTOM_DOMAIN_IPA_EN[w]) return CUSTOM_DOMAIN_IPA_EN[w]!;
  if (UNSTRESSED_FUNCTION_WORDS_EN[w]) return UNSTRESSED_FUNCTION_WORDS_EN[w]!;

  const direct = dict[w];
  if (direct) return arpabetToKokoroIpa(direct);

  // Morphological suffix fallback (`medals` -> `medal` + `z`, `dissolved` -> `dissolve` + `d`, `leaning` -> `lean` + `ɪŋ`)
  if (w.endsWith("'s") && dict[w.slice(0, -2)]) {
    const stem = arpabetToKokoroIpa(dict[w.slice(0, -2)]!);
    return `${stem}${/[ptkfθ]$/.test(stem) ? "s" : "z"}`;
  }
  if (w.endsWith("s") && w.length > 3 && dict[w.slice(0, -1)]) {
    const stem = arpabetToKokoroIpa(dict[w.slice(0, -1)]!);
    return `${stem}${/[szʃʒʧʤ]$/.test(stem) ? "ᵻz" : /[ptkfθ]$/.test(stem) ? "s" : "z"}`;
  }
  if (w.endsWith("es") && w.length > 4 && dict[w.slice(0, -2)]) {
    const stem = arpabetToKokoroIpa(dict[w.slice(0, -2)]!);
    return `${stem}ᵻz`;
  }
  if (w.endsWith("ed") && w.length > 4) {
    const base1 = dict[w.slice(0, -2)];
    const base2 = dict[w.slice(0, -1)];
    if (base1 || base2) {
      const stem = arpabetToKokoroIpa((base1 ?? base2)!);
      return `${stem}${/[td]$/.test(stem) ? "ᵻd" : /[pkfθsʃʧ]$/.test(stem) ? "t" : "d"}`;
    }
  }
  if (w.endsWith("ing") && w.length > 5) {
    const base1 = dict[w.slice(0, -3)];
    const base2 = dict[`${w.slice(0, -3)}e`];
    if (base1 || base2) {
      return `${arpabetToKokoroIpa((base1 ?? base2)!)}ɪŋ`;
    }
  }

  return fallbackRuleG2pEnglishWord(w);
}

/**
 * Cleanroom Phonemic Bahasa Indonesia (`id`) -> Kokoro IPA converter.
 * Maps Indonesian digraphs (`ng`, `ny`, `sy`, `kh`), affricates (`c -> ʧ`, `j -> ʤ`),
 * tapped `r -> ɾ`, prefix schwas, and penultimate syllable stress `'ˈ'`.
 */
function indonesianWordToKokoroIpa(rawWord: string): string {
  const w = rawWord.toLowerCase().replace(/[^a-z']/g, "");
  if (!w) return "";
  if (w.length === 1) return w === "c" ? "ʧe" : w;

  // Schwa on common unstressed Indonesian prefixes (`me-`, `pe-`, `ber-`, `ter-`, `se-`, `ke-`)
  let s = w.replace(/^(me|pe|se|ke)(?=[a-z]{3,})/, "$1\u0001");
  s = s.replace(/^(b|t)er(?=[a-z]{2,})/, "$1əɾ");
  s = s.replace(/\u0001/g, "");
  if (/^(me|pe|se|ke)[a-z]{3,}/.test(w)) {
    s = `${w[0]}ə${w.slice(2)}`;
  }

  const tokens: string[] = [];
  let i = 0;
  while (i < s.length) {
    const pair = s.slice(i, i + 2);
    if (pair === "ng") {
      tokens.push("ŋ");
      i += 2;
      continue;
    }
    if (pair === "ny") {
      tokens.push("ɲ");
      i += 2;
      continue;
    }
    if (pair === "sy") {
      tokens.push("ʃ");
      i += 2;
      continue;
    }
    if (pair === "kh") {
      tokens.push("x");
      i += 2;
      continue;
    }
    if (pair === "ai" && i + 2 === s.length) {
      tokens.push("I");
      i += 2;
      continue;
    }
    if (pair === "au") {
      tokens.push("W");
      i += 2;
      continue;
    }
    if (pair === "oi") {
      tokens.push("Y");
      i += 2;
      continue;
    }

    const ch = s[i]!;
    if (ch === "c") tokens.push("ʧ");
    else if (ch === "j") tokens.push("ʤ");
    else if (ch === "g") tokens.push("ɡ");
    else if (ch === "y") tokens.push("j");
    else if (ch === "r") tokens.push("ɾ");
    else if (ch === "q") tokens.push("k");
    else if (ch === "x") tokens.push("ks");
    else if (ch === "k" && i === s.length - 1) tokens.push("ʔ");
    else if (ch === "'") tokens.push("ʔ");
    else tokens.push(ch);
    i += 1;
  }

  // Insert penultimate vowel stress `'ˈ'` for natural Indonesian cadence
  const vowelIndices: number[] = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    if (/^[aiueoəIWYA]$/.test(tokens[idx]!)) {
      vowelIndices.push(idx);
    }
  }
  if (vowelIndices.length > 0) {
    let targetVowel =
      vowelIndices.length >= 2
        ? vowelIndices[vowelIndices.length - 2]!
        : vowelIndices[0]!;
    // If penultimate vowel is schwa `ə` and final vowel isn't, stress the final syllable (standard Indonesian phonology!)
    if (tokens[targetVowel] === "ə" && vowelIndices.length >= 2) {
      targetVowel = vowelIndices[vowelIndices.length - 1]!;
    }
    tokens[targetVowel] = `ˈ${tokens[targetVowel]}`;
  }

  return tokens.join("");
}

/**
 * Expands `[[display|spoken]]` dual-token syntax in `rawScript` while preserving natural punctuation
 * pauses (`,`, `.`, `?`, `!`, `:`, `;`, `—`) so `Kokoro-82M` breathes naturally at clause boundaries.
 */
export function expandRawScriptToSpokenText(rawScript: string): string {
  // Replace `[[display|spoken]]` directly in-place so surrounding commas/periods remain intact
  const expanded = rawScript.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2");
  // Fallback if malformed brackets exist
  if (expanded.includes("[[")) {
    return parseDualTokenScript(rawScript)
      .map((seg) => seg.spoken)
      .join(" ")
      .trim();
  }
  return expanded.replace(/\s+/g, " ").trim();
}

export function phonemesToKokoroTokenIds(phonemes: string): number[] {
  const ids: number[] = [];
  for (const ch of phonemes) {
    const id = KOKORO_VOCAB[ch];
    if (id !== undefined) {
      ids.push(id);
    }
  }
  return ids;
}

export interface KokoroPhonemizedChunk {
  phonemes: string;
  tokenIds: number[];
}

export async function phonemizeScriptForKokoro(
  rawScript: string,
  lang = "en",
): Promise<{
  spokenText: string;
  fullPhonemes: string;
  chunks: KokoroPhonemizedChunk[];
}> {
  const isId = lang.toLowerCase().startsWith("id");
  const rawSpoken = expandRawScriptToSpokenText(rawScript);
  const normalizedText = normalizeSpokenNumbers(rawSpoken, isId);
  const dict = isId ? {} : await getCmuDict();

  // Tokenize words & punctuation while keeping breath punctuation
  const parts = normalizedText.match(/[A-Za-zÀ-ÿ']+|[,.;:!?—]/g) ?? [];
  const phonemePieces: string[] = [];

  for (const part of parts) {
    if (/^[,.;:!?—]$/.test(part)) {
      if (phonemePieces.length > 0) {
        phonemePieces[phonemePieces.length - 1] = `${phonemePieces[phonemePieces.length - 1]}${part}`;
      }
      continue;
    }
    const wordIpa = isId
      ? indonesianWordToKokoroIpa(part)
      : lookupEnglishWordIpa(part, dict);
    if (wordIpa) {
      phonemePieces.push(wordIpa);
    }
  }

  const fullPhonemes = phonemePieces.join(" ").trim() || (isId ? "sˈiap." : "ɹˈɛdi.");

  // Split into safe `<= 420` token chunks at clause punctuation so we never exceed Kokoro's 510-token window
  const rawClauses = fullPhonemes.split(/(?<=[.!?—;:])\s+/).filter((c) => c.trim().length > 0);
  const chunks: KokoroPhonemizedChunk[] = [];
  let acc = "";

  for (const clause of rawClauses.length > 0 ? rawClauses : [fullPhonemes]) {
    const candidate = acc ? `${acc} ${clause}` : clause;
    if (phonemesToKokoroTokenIds(candidate).length <= 420) {
      acc = candidate;
    } else {
      if (acc) {
        chunks.push({ phonemes: acc, tokenIds: phonemesToKokoroTokenIds(acc) });
      }
      const ids = phonemesToKokoroTokenIds(clause).slice(0, 490);
      chunks.push({ phonemes: clause, tokenIds: ids });
      acc = "";
    }
  }
  if (acc) {
    chunks.push({ phonemes: acc, tokenIds: phonemesToKokoroTokenIds(acc) });
  }

  return {
    spokenText: normalizedText,
    fullPhonemes,
    chunks: chunks.filter((c) => c.tokenIds.length > 0),
  };
}
