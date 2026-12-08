/**
 * Finding the right part of a long file without reading it all: the text is
 * cut into passages of about PASSAGE_CHARS, ending at a paragraph, line,
 * sentence or word where possible, and passages are ranked by how many of
 * the query's words they contain. Done on the phone each time it's asked, so
 * nothing is stored or sent beyond the passages returned.
 */

export const PASSAGE_CHARS = 1500;

export interface Passage {
  start: number;
  end: number;
  text: string;
}

export function splitPassages(text: string, size = PASSAGE_CHARS): Passage[] {
  const passages: Passage[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      // Prefer a natural break in the last fifth of the passage.
      const window = text.slice(start + Math.floor(size * 0.8), end);
      const breaks = ['\n\n', '\n', '. ', '। ', ' '].map((b) => window.lastIndexOf(b)).find((at) => at >= 0);
      if (breaks !== undefined) end = start + Math.floor(size * 0.8) + breaks + 1;
    }
    passages.push({ start, end, text: text.slice(start, end) });
    start = end;
  }
  return passages;
}

/** Words to look for: lower case, at least 2 characters, at most 12 of them. */
const wordsOf = (query: string) => [...new Set(query.toLowerCase().split(/[\s,;:!?"'()]+/).filter((w) => w.length >= 2))].slice(0, 12);

/**
 * The passages that best match `query`, best first: more different words
 * found beats more repeats of one word. Plain substring matching, so it
 * works the same for Hindi, which has no word boundaries regex can see.
 */
export function findPassages(text: string, query: string, limit = 5): Passage[] {
  const words = wordsOf(query);
  if (!words.length) return [];
  return splitPassages(text)
    .map((passage) => {
      const lower = passage.text.toLowerCase();
      const hits = words.map((word) => lower.split(word).length - 1);
      return { passage, found: hits.filter((n) => n > 0).length, total: hits.reduce((a, n) => a + Math.min(n, 5), 0) };
    })
    .filter((r) => r.found > 0)
    .sort((a, b) => b.found - a.found || b.total - a.total || a.passage.start - b.passage.start)
    .slice(0, limit)
    .map((r) => r.passage);
}
