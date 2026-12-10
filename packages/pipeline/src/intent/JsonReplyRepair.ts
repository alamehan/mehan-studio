/**
 * JSON reply repair (text layers). Turns what chat AIs actually paste — prose around a fenced
 * block, smart quotes, unescaped dialogue quotes, comments, trailing commas, replies cut off
 * by an output limit — back into parseable JSON. Shared by every AI path (BYOAI, API key, agent).
 */

/**
 * Layer 1: Strips 3+ backtick or tilde Markdown code fences (` ```json ... ``` ` or `~~~json ... ~~~`)
 * and surrounding conversational prose.
 */
export function stripMarkdownAndProse(rawInput: string): {
  extracted: string;
  didStrip: boolean;
} {
  const trimmed = rawInput.trim();
  const fenceMatch = /(?:`{3,}|~{3,})(?:json|jsonc|javascript|ts)?\s*([\s\S]*?)(?:`{3,}|~{3,})/i.exec(
    trimmed,
  );
  const candidate = fenceMatch ? fenceMatch[1]!.trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  if (firstBrace === -1) {
    return { extracted: candidate, didStrip: candidate !== rawInput };
  }

  let depth = 0;
  let inStr = false;
  let esc = false;
  let lastMatchingBrace = -1;

  for (let i = firstBrace; i < candidate.length; i += 1) {
    const ch = candidate[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        lastMatchingBrace = i;
        break;
      }
    }
  }

  const sliced =
    lastMatchingBrace !== -1
      ? candidate.slice(firstBrace, lastMatchingBrace + 1)
      : candidate.slice(firstBrace);

  return {
    extracted: sliced,
    didStrip: sliced !== rawInput.trim(),
  };
}

function stripSingleLineComments(input: string): { stripped: string; didStripComments: boolean } {
  let out = "";
  let inStr = false;
  let esc = false;
  let changed = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const next = input[i + 1] ?? "";
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      changed = true;
      while (i < input.length && input[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    out += ch;
  }

  return { stripped: out, didStripComments: changed };
}

function nextNonWhitespaceIndex(src: string, fromIdx: number): number {
  for (let j = fromIdx; j < src.length; j += 1) {
    if (!/\s/.test(src[j]!)) return j;
  }
  return -1;
}

function looksLikeJsonArrayElementStart(src: string, idx: number): boolean {
  if (idx < 0 || idx >= src.length) return true;
  const ch = src[idx]!;
  if (ch === '"' || ch === "{" || ch === "[" || ch === "]" || ch === "-" || (ch >= "0" && ch <= "9")) {
    return true;
  }
  const tail = src.slice(idx, idx + 6);
  return /^(?:true|false|null)(?:[\s,\]}]|$)/.test(tail);
}

/**
 * Layer 2: Normalizes smart/curly quotes (`“ ” ‘ ’`) and escapes bare inner double-quotes
 * inside string values — including dialogue followed by commas or colons
 * (e.g. `"rawScript": "He shouted "Run!", then ducked"` or `"Label "Warning": acid"`).
 */
export function normalizeSmartQuotesAndInnerQuotes(input: string): {
  normalized: string;
  didNormalize: boolean;
} {
  const commentCleaned = stripSingleLineComments(input);
  const curlyReplaced = commentCleaned.stripped
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  let out = "";
  let inStr = false;
  let inKeyString = false;
  let esc = false;
  let fixedInner = false;
  const containers: ("{" | "[")[] = [];
  let expectingKey = false;

  for (let i = 0; i < curlyReplaced.length; i += 1) {
    const ch = curlyReplaced[i]!;
    if (!inStr) {
      if (ch === "{") {
        containers.push("{");
        expectingKey = true;
      } else if (ch === "[") {
        containers.push("[");
        expectingKey = false;
      } else if (ch === "}" || ch === "]") {
        containers.pop();
        expectingKey = false;
      } else if (ch === ":") {
        expectingKey = false;
      } else if (ch === ",") {
        expectingKey = containers[containers.length - 1] === "{";
      } else if (ch === '"') {
        inStr = true;
        inKeyString = expectingKey;
      }
      out += ch;
      continue;
    }

    if (esc) {
      esc = false;
      out += ch;
      continue;
    }

    if (ch === "\\") {
      esc = true;
      out += ch;
      continue;
    }

    if (ch === '"') {
      const nextIdx = nextNonWhitespaceIndex(curlyReplaced, i + 1);
      const nextCh = nextIdx >= 0 ? curlyReplaced[nextIdx]! : "";

      let isClosingQuote = false;
      if (inKeyString) {
        isClosingQuote = nextCh === ":" || nextCh === "";
      } else if (nextCh === "}" || nextCh === "]" || nextCh === "") {
        isClosingQuote = true;
      } else if (nextCh === ",") {
        const afterCommaIdx = nextNonWhitespaceIndex(curlyReplaced, nextIdx + 1);
        const afterCommaCh = afterCommaIdx >= 0 ? curlyReplaced[afterCommaIdx]! : "";
        const topContainer = containers[containers.length - 1];
        if (topContainer === "{") {
          isClosingQuote = afterCommaCh === '"' || afterCommaCh === "}" || afterCommaCh === "";
        } else {
          isClosingQuote = looksLikeJsonArrayElementStart(curlyReplaced, afterCommaIdx);
        }
      }

      if (isClosingQuote) {
        inStr = false;
        inKeyString = false;
        out += '"';
      } else {
        out += '\\"';
        fixedInner = true;
      }
      continue;
    }

    if (ch === "\n") {
      out += "\\n";
      fixedInner = true;
      continue;
    }
    if (ch === "\r") {
      continue;
    }

    out += ch;
  }

  return {
    normalized: out,
    didNormalize: commentCleaned.didStripComments || curlyReplaced !== commentCleaned.stripped || fixedInner,
  };
}

/**
 * Layer 3: Strips JSONC comments, removes trailing commas before `}` or `]`,
 * and balances truncated trailing quotes/brackets/braces when a web chat hits output limits.
 */
export function repairTrailingCommasAndTruncation(input: string): {
  repaired: string;
  didRepair: boolean;
} {
  const { stripped } = stripSingleLineComments(input);
  const cleaned = stripped.replace(/,\s*([}\]])/g, "$1");

  const stack: ("{" | "[")[] = [];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") stack.push("{");
    else if (ch === "[") stack.push("[");
    else if (ch === "}" && stack[stack.length - 1] === "{") stack.pop();
    else if (ch === "]" && stack[stack.length - 1] === "[") stack.pop();
  }

  let closed = cleaned;
  if (inStr) {
    closed += '"';
  }
  if (stack.length > 0) {
    if (/:\s*$/.test(closed)) {
      closed += "null";
    } else {
      closed = closed.replace(/,\s*$/, "");
    }
    for (let s = stack.length - 1; s >= 0; s -= 1) {
      closed += stack[s] === "{" ? "}" : "]";
    }
    closed = closed.replace(/,\s*([}\]])/g, "$1");
  }

  return {
    repaired: closed,
    didRepair: closed !== input,
  };
}
