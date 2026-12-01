import { beforeEach, describe, expect, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/db/migrate';
import {
  addTrack,
  getTracks,
  listAlbums,
  listArtists,
  listTracks,
  syncDeviceTracks,
  type TrackInput,
} from '@/db/tracksRepo';
import { tagsFromFileName } from '@/lib/songName';

import { openTestDatabase } from './sqlite';

let db: SQLiteDatabase;

const song = (n: number, title: string, artist: string | null, album: string | null): TrackInput => ({
  uri: `content://media/external/audio/media/${n}`,
  title,
  artist,
  album,
  durationMs: 200_000,
});

const LIBRARY = [
  song(1, 'Tum Hi Ho', 'Arijit Singh', 'Aashiqui 2'),
  song(2, 'Channa Mereya', 'Arijit Singh', 'Ae Dil Hai Mushkil'),
  song(3, 'Kesariya', 'Arijit Singh', 'Brahmastra'),
  song(4, 'Kun Faya Kun', 'A.R. Rahman', 'Rockstar'),
  song(5, '100% Pure', null, null),
];

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  await syncDeviceTracks(db, LIBRARY);
});

const titles = async (query: string) => (await listTracks(db, { query })).map((t) => t.title);

describe('searching the library', () => {
  test('matches the title, artist or album, ignoring case', async () => {
    expect(await titles('arijit')).toEqual(['Channa Mereya', 'Kesariya', 'Tum Hi Ho']);
    expect(await titles('ROCKSTAR')).toEqual(['Kun Faya Kun']);
  });

  test('every word must match, in any order and across fields', async () => {
    expect(await titles('tum arijit')).toEqual(['Tum Hi Ho']);
    expect(await titles('arijit rahman')).toEqual([]);
  });

  test('wildcard characters are searched for literally', async () => {
    expect(await titles('100%')).toEqual(['100% Pure']);
    expect(await titles('_')).toEqual([]);
  });

  test('artists and albums group songs, with untagged songs last', async () => {
    expect(await listArtists(db)).toEqual([
      { name: 'A.R. Rahman', trackCount: 1 },
      { name: 'Arijit Singh', trackCount: 3 },
      { name: null, trackCount: 1 },
    ]);
    const albums = await listAlbums(db);
    expect(albums[albums.length - 1]).toEqual({ name: null, artist: null, trackCount: 1 });
    expect((await listTracks(db, { artist: null })).map((t) => t.title)).toEqual(['100% Pure']);
  });

  test('getTracks keeps the order asked for and skips unknown ids', async () => {
    const all = await listTracks(db);
    const [a, b] = [all[3].id, all[0].id];
    expect((await getTracks(db, [a, 9999, b])).map((t) => t.id)).toEqual([a, b]);
  });
});

describe('rescanning the phone', () => {
  test('adds new songs, updates changed tags, removes missing ones and keeps ids', async () => {
    const before = await listTracks(db);
    const tumHiHoId = before.find((t) => t.title === 'Tum Hi Ho')!.id;

    const result = await syncDeviceTracks(db, [
      { ...LIBRARY[0], album: 'Aashiqui 2 (Deluxe)' },
      LIBRARY[1],
      song(6, 'Apna Bana Le', 'Arijit Singh', 'Bhediya'),
    ]);

    expect(result).toEqual({ added: 1, removed: 3, total: 3 });
    const after = await listTracks(db);
    expect(after.map((t) => t.title)).toEqual(['Apna Bana Le', 'Channa Mereya', 'Tum Hi Ho']);
    const tumHiHo = after.find((t) => t.title === 'Tum Hi Ho')!;
    expect(tumHiHo.id).toBe(tumHiHoId);
    expect(tumHiHo.album).toBe('Aashiqui 2 (Deluxe)');
  });

  test('imported songs are left alone', async () => {
    await addTrack(db, { uri: 'file:///data/music/1-song.mp3', title: 'My Recording' }, 'imported');
    await syncDeviceTracks(db, []);
    expect((await listTracks(db)).map((t) => [t.title, t.source])).toEqual([['My Recording', 'imported']]);
  });

  test('a song listed twice is added once', async () => {
    const result = await syncDeviceTracks(db, [...LIBRARY, LIBRARY[0]]);
    expect(result.added).toBe(0);
    expect(result.total).toBe(LIBRARY.length);
  });
});

describe('names of untagged files', () => {
  test('"Artist - Title" is split; anything else is the title', () => {
    expect(tagsFromFileName('Arijit Singh - Tum Hi Ho.mp3')).toEqual({ artist: 'Arijit Singh', title: 'Tum Hi Ho' });
    expect(tagsFromFileName('voice_note_01.m4a')).toEqual({ artist: null, title: 'voice note 01' });
    expect(tagsFromFileName('a - b - c.mp3')).toEqual({ artist: null, title: 'a - b - c' });
  });
});
