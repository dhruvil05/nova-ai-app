import type { SQLiteDatabase } from 'expo-sqlite';

import { listTracks, type Track } from '@/db/tracksRepo';

/**
 * Ranking for spoken or typed music requests (spec §10.2). Exact matches
 * come first, best first; when nothing matches exactly, close spellings
 * still find the song, since names heard or typed are often a letter off
 * ("arjit sing" for "Arijit Singh", "kesriya" for "Kesariya").
 */

type Song = Pick<Track, 'title' | 'artist' | 'album'>;

/**
 * Lower case, Latin accents and punctuation removed, so "Kun Fayā Kun!" is
 * "kun faya kun". Vowel signs of Indian scripts are kept: in "तुम" they're
 * part of the word, not decoration.
 */
export function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

const words = (text: string | null) => (text ? normalize(text).split(' ').filter(Boolean) : []);

/** How alike two words are, from 0 to 1, by edit distance. */
export function similarity(a: string, b: string) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length);
}

/** Below this, a word is too different to count as a misspelling. */
const CLOSE_ENOUGH = 0.7;

/** How well one query word matches a word of the song: exact, the start of it, or a close spelling. */
function wordScore(queryWord: string, songWord: string) {
  if (songWord === queryWord) return 1;
  if (queryWord.length >= 2 && songWord.startsWith(queryWord)) return 0.9;
  if (queryWord.length >= 3 && songWord.includes(queryWord)) return 0.75;
  // Very short words must match exactly; "ho" is not a misspelling of "hi".
  if (queryWord.length < 4) return 0;
  const score = similarity(queryWord, songWord);
  return score >= CLOSE_ENOUGH ? score * 0.85 : 0;
}

/** Fields in order of weight: the title counts most, then the artist, then the album. */
const FIELD_WEIGHT = { title: 1, artist: 0.9, album: 0.7 } as const;

/**
 * How well a song matches the query, 0 when some word of the query matches
 * nothing in it. A query that is the whole title or artist scores highest.
 */
export function scoreSong(query: string, song: Song) {
  const queryWords = words(query);
  if (!queryWords.length) return 0;
  const fields = (['title', 'artist', 'album'] as const).map((field) => ({ field, words: words(song[field]) }));
  let total = 0;
  for (const queryWord of queryWords) {
    let best = 0;
    for (const { field, words: fieldWords } of fields) {
      for (const songWord of fieldWords) best = Math.max(best, wordScore(queryWord, songWord) * FIELD_WEIGHT[field]);
    }
    if (best === 0) return 0;
    total += best;
  }
  const whole = normalize(query);
  // The query is the whole title or the whole artist: "kesariya", "arijit singh".
  const exactBonus = whole === normalize(song.title) ? 1 : song.artist && whole === normalize(song.artist) ? 0.5 : 0;
  return total / queryWords.length + exactBonus;
}

/** The songs that match, best first; ties keep their order (alphabetical from the database). */
export function rankSongs<T extends Song>(query: string, songs: T[]): T[] {
  return songs
    .map((song, i) => ({ song, i, score: scoreSong(query, song) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((entry) => entry.song);
}

/**
 * Songs for a request, best first. Songs containing every word are used when
 * there are any; otherwise the whole library is ranked by close spelling, and
 * `exact` is false so the caller can say these are near matches.
 */
export async function findSongs(db: SQLiteDatabase, query: string, { limit = 10 } = {}) {
  const exact = await listTracks(db, { query, limit: 2000 });
  if (exact.length) return { tracks: rankSongs(query, exact).slice(0, limit), exact: true };
  const close = rankSongs(query, await listTracks(db, { limit: 10_000 }));
  return { tracks: close.slice(0, limit), exact: false };
}
