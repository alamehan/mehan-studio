/**
 * Whether a Sand3D asset title really names the thing a film asked for. Automatic picks (no
 * human in the loop) need the same head noun on both sides: a "rescue dog" is not a "dog door
 * flap" (head: flap), and "ion" must not match "pavilion". English noun phrases put the head
 * last ("golden retriever dog"), or before "of" ("bowl of soup").
 */

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("es") && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function headNoun(phrase: string): string {
  let t = phrase.toLowerCase().replace(/[-_]/g, " ");
  t = t.split(/[,([]|\s-\s/)[0] ?? t;
  t = t.split(/\s+of\s+/)[0] ?? t;
  const words = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !/^\d/.test(w));
  return stem(words[words.length - 1] ?? "");
}

export function isRelevantSand3dTitle(query: string, title: string): boolean {
  const want = headNoun(query);
  if (!want) return false;
  return headNoun(title) === want;
}
