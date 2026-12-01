import type { SQLiteDatabase } from 'expo-sqlite';

export type TrackSource = 'device' | 'imported';

export interface Track {
  id: number;
  /** content:// URI of a song on the phone, or the file:// path of an imported one. */
  uri: string;
  title: string;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
  source: TrackSource;
  addedAt: number;
}

/** What a new or rescanned track is made from. */
export interface TrackInput {
  uri: string;
  title: string;
  artist?: string | null;
  album?: string | null;
  durationMs?: number | null;
}

export interface ArtistSummary {
  /** null for songs without an artist tag. */
  name: string | null;
  trackCount: number;
}

export interface AlbumSummary {
  name: string | null;
  artist: string | null;
  trackCount: number;
}

interface TrackRow {
  id: number;
  uri: string;
  title: string;
  artist: string | null;
  album: string | null;
  duration_ms: number | null;
  source: TrackSource;
  added_at: number;
}

function toTrack(row: TrackRow): Track {
  return {
    id: row.id,
    uri: row.uri,
    title: row.title,
    artist: row.artist,
    album: row.album,
    durationMs: row.duration_ms,
    source: row.source,
    addedAt: row.added_at,
  };
}

const ORDER = 'ORDER BY title COLLATE NOCASE, id';

/** Escapes LIKE wildcards so a search for "100%" means the text "100%". */
const likeWord = (word: string) => `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * SQL conditions that every word of the query appears in the title, artist
 * or album, in any order: "arijit tum" finds "Tum Hi Ho" by Arijit Singh.
 */
function matchAllWords(query: string) {
  const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const sql = words.map(
    () => "(title LIKE ? ESCAPE '\\' OR IFNULL(artist, '') LIKE ? ESCAPE '\\' OR IFNULL(album, '') LIKE ? ESCAPE '\\')"
  );
  const params = words.flatMap((word) => [likeWord(word), likeWord(word), likeWord(word)]);
  return { sql, params };
}

export interface TrackFilter {
  /** Words to find in the title, artist or album. */
  query?: string;
  /** Only this artist's songs; null means songs without an artist. */
  artist?: string | null;
  /** Only this album's songs; null means songs without an album. */
  album?: string | null;
  limit?: number;
}

export async function listTracks(db: SQLiteDatabase, { query, artist, album, limit = 5000 }: TrackFilter = {}) {
  const conditions: string[] = [];
  const params: (string | number | null)[] = [];
  if (query?.trim()) {
    const match = matchAllWords(query);
    conditions.push(...match.sql);
    params.push(...match.params);
  }
  if (artist !== undefined) {
    conditions.push('artist IS ?');
    params.push(artist);
  }
  if (album !== undefined) {
    conditions.push('album IS ?');
    params.push(album);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.getAllAsync<TrackRow>(`SELECT * FROM tracks ${where} ${ORDER} LIMIT ?`, ...params, limit);
  return rows.map(toTrack);
}

/** Tracks by id, in the order asked for. Unknown ids are left out. */
export async function getTracks(db: SQLiteDatabase, ids: number[]) {
  if (!ids.length) return [];
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT * FROM tracks WHERE id IN (${ids.map(() => '?').join(', ')})`,
    ...ids
  );
  const byId = new Map(rows.map((row) => [row.id, toTrack(row)]));
  return ids.map((id) => byId.get(id)).filter((track): track is Track => !!track);
}

export async function countTracks(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM tracks');
  return row?.n ?? 0;
}

export async function listArtists(db: SQLiteDatabase): Promise<ArtistSummary[]> {
  const rows = await db.getAllAsync<{ name: string | null; n: number }>(
    'SELECT artist AS name, COUNT(*) AS n FROM tracks GROUP BY artist ORDER BY artist IS NULL, artist COLLATE NOCASE'
  );
  return rows.map((row) => ({ name: row.name, trackCount: row.n }));
}

export async function listAlbums(db: SQLiteDatabase): Promise<AlbumSummary[]> {
  // An album's artist is the one most of its songs share; MIN() picks one consistently.
  const rows = await db.getAllAsync<{ name: string | null; artist: string | null; n: number }>(
    'SELECT album AS name, MIN(artist) AS artist, COUNT(*) AS n FROM tracks GROUP BY album ORDER BY album IS NULL, album COLLATE NOCASE'
  );
  return rows.map((row) => ({ name: row.name, artist: row.artist, trackCount: row.n }));
}

export async function addTrack(db: SQLiteDatabase, input: TrackInput, source: TrackSource): Promise<Track> {
  const now = Date.now();
  const result = await db.runAsync(
    'INSERT INTO tracks (uri, title, artist, album, duration_ms, source, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    input.uri,
    input.title,
    input.artist ?? null,
    input.album ?? null,
    input.durationMs ?? null,
    source,
    now
  );
  return {
    id: result.lastInsertRowId,
    uri: input.uri,
    title: input.title,
    artist: input.artist ?? null,
    album: input.album ?? null,
    durationMs: input.durationMs ?? null,
    source,
    addedAt: now,
  };
}

export async function deleteTrack(db: SQLiteDatabase, id: number) {
  await db.runAsync('DELETE FROM tracks WHERE id = ?', id);
}

/**
 * Makes the device songs in the library match a fresh scan: new songs are
 * added, changed tags updated, and songs no longer on the phone removed.
 * Imported songs are left alone. Track ids of songs still there don't change.
 */
export async function syncDeviceTracks(db: SQLiteDatabase, songs: TrackInput[]) {
  const existing = await db.getAllAsync<{ id: number; uri: string }>("SELECT id, uri FROM tracks WHERE source = 'device'");
  const known = new Map(existing.map((row) => [row.uri, row.id]));
  const seen = new Set<string>();
  let added = 0;
  const now = Date.now();

  await db.withTransactionAsync(async () => {
    for (const song of songs) {
      if (seen.has(song.uri)) continue;
      seen.add(song.uri);
      const id = known.get(song.uri);
      if (id === undefined) {
        added++;
        await db.runAsync(
          "INSERT OR IGNORE INTO tracks (uri, title, artist, album, duration_ms, source, added_at) VALUES (?, ?, ?, ?, ?, 'device', ?)",
          song.uri,
          song.title,
          song.artist ?? null,
          song.album ?? null,
          song.durationMs ?? null,
          now
        );
      } else {
        await db.runAsync(
          'UPDATE tracks SET title = ?, artist = ?, album = ?, duration_ms = ? WHERE id = ?',
          song.title,
          song.artist ?? null,
          song.album ?? null,
          song.durationMs ?? null,
          id
        );
      }
    }
    for (const row of existing) {
      if (!seen.has(row.uri)) await db.runAsync('DELETE FROM tracks WHERE id = ?', row.id);
    }
  });

  return { added, removed: existing.filter((row) => !seen.has(row.uri)).length, total: seen.size };
}
