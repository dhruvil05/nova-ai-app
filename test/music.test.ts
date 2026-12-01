import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/db/migrate';
import { syncDeviceTracks, type TrackInput } from '@/db/tracksRepo';
import { normalize, rankSongs, similarity } from '@/lib/musicMatch';

import { FakePlaylist } from './fakePlaylist';
import { openTestDatabase } from './sqlite';

// The AI's music tools (spec §8.2) with the real library SQL and player,
// and a fake expo-audio playlist in place of the phone's audio.

let mockPlaylist: FakePlaylist;
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock('@/services/loadAudio', () => ({
  loadAudio: async () => ({ setAudioModeAsync: async () => {}, createAudioPlaylist: () => mockPlaylist }),
}));

type ToolsModule = typeof import('@/ai/tools/music');
let tools: ToolsModule['musicTools'];
let db: SQLiteDatabase;

const song = (n: number, title: string, artist: string | null, album: string | null): TrackInput => ({
  uri: `content://media/external/audio/media/${n}`,
  title,
  artist,
  album,
  durationMs: 240_000,
});

const LIBRARY = [
  song(1, 'Tum Hi Ho', 'Arijit Singh', 'Aashiqui 2'),
  song(2, 'Channa Mereya', 'Arijit Singh', 'Ae Dil Hai Mushkil'),
  song(3, 'Kesariya', 'Arijit Singh', 'Brahmastra'),
  song(4, 'Kun Faya Kun', 'A.R. Rahman', 'Rockstar'),
  song(5, 'Jai Ho', 'A.R. Rahman', 'Slumdog Millionaire'),
  song(6, 'Kesariya Balam', 'Mame Khan', 'Rajasthani Folk'),
  song(7, 'तुम ही हो', 'अरिजीत सिंह', null),
];

const run = (name: string, input: Record<string, unknown> = {}) => {
  const tool = tools.find((t) => t.name === name)!;
  return tool.run(input, { db, conversationId: 1 });
};
const titles = (result: Record<string, unknown>) => (result.songs as { title: string }[]).map((s) => s.title);
/** What the fake playlist would play, in order. */
const queued = () => mockPlaylist.sources.map((s) => LIBRARY.find((t) => t.uri === s.uri)!.title);
const songTitle = (result: Record<string, unknown>) => (result.song as { title: string }).title;

beforeEach(async () => {
  mockPlaylist = new FakePlaylist();
  db = openTestDatabase();
  await migrate(db);
  await syncDeviceTracks(db, LIBRARY);
  // A fresh player each test.
  jest.isolateModules(() => {
    tools = (require('@/ai/tools/music') as ToolsModule).musicTools;
  });
});

describe('matching', () => {
  test('normalize drops case, accents and punctuation but keeps Indian vowel signs', () => {
    expect(normalize('Kun Fayā Kun!')).toBe('kun faya kun');
    expect(normalize('A.R. Rahman')).toBe('a r rahman');
    expect(normalize('तुम ही हो')).toBe('तुम ही हो');
  });

  test('similarity is 1 for the same word and falls with each edit', () => {
    expect(similarity('arijit', 'arijit')).toBe(1);
    expect(similarity('arjit', 'arijit')).toBeCloseTo(5 / 6);
    expect(similarity('abc', 'xyz')).toBe(0);
  });

  test('a whole title beats a title that only contains the words', () => {
    const songs = [
      { title: 'Kesariya Balam', artist: 'Mame Khan', album: null },
      { title: 'Kesariya', artist: 'Arijit Singh', album: null },
    ];
    expect(rankSongs('kesariya', songs).map((s) => s.title)).toEqual(['Kesariya', 'Kesariya Balam']);
  });

  test('short words must match exactly, so "ho" is not "hi"', () => {
    expect(rankSongs('ho', [{ title: 'Hi', artist: null, album: null }])).toEqual([]);
  });
});

describe('search_music', () => {
  test('finds an artist’s songs', async () => {
    const result = await run('search_music', { query: 'arijit' });
    expect(result.count).toBe(3);
    expect(titles(result).sort()).toEqual(['Channa Mereya', 'Kesariya', 'Tum Hi Ho']);
    expect(result.note).toBeUndefined();
  });

  test('allows for misspellings, and says the matches are close rather than exact', async () => {
    const result = await run('search_music', { query: 'arjit sing' });
    expect(titles(result).sort()).toEqual(['Channa Mereya', 'Kesariya', 'Tum Hi Ho']);
    expect(result.note).toMatch(/closest/);
    expect(titles(await run('search_music', { query: 'kesriya' }))[0]).toBe('Kesariya');
  });

  test('finds songs written in Devanagari', async () => {
    expect(titles(await run('search_music', { query: 'तुम' }))).toEqual(['तुम ही हो']);
  });

  test('says plainly when nothing matches', async () => {
    expect(await run('search_music', { query: 'Taylor Swift' })).toEqual({ count: 0, message: 'No songs match "Taylor Swift".' });
  });

  test('explains an empty library', async () => {
    await syncDeviceTracks(db, []);
    expect((await run('search_music', { query: 'anything' })).message).toMatch(/library is empty/);
  });
});

describe('play_music', () => {
  test('plays the matching songs, best match first', async () => {
    const result = await run('play_music', { query: 'Kesariya' });
    expect(result.played).toBe(true);
    expect((result.now_playing as { title: string }).title).toBe('Kesariya');
    expect(queued()).toEqual(['Kesariya', 'Kesariya Balam']);
    expect(mockPlaylist.playing).toBe(true);
    expect(mockPlaylist.lockScreen).toEqual(['Kesariya']);
  });

  test('plays chosen songs in the order given, skipping unknown ids', async () => {
    const result = await run('play_music', { track_ids: [5, 1, 999, 4] });
    expect(result.queued).toBe(3);
    expect(queued()).toEqual(['Jai Ho', 'Tum Hi Ho', 'Kun Faya Kun']);
  });

  test('with nothing named, plays the whole library shuffled', async () => {
    const result = await run('play_music');
    expect(result).toMatchObject({ played: true, queued: LIBRARY.length, shuffle: true });
    expect([...queued()].sort()).toEqual(LIBRARY.map((t) => t.title).sort());
  });

  test('nothing matching plays nothing and says so', async () => {
    expect(await run('play_music', { query: 'zzzz qqqq' })).toEqual({
      played: false,
      message: 'No songs match "zzzz qqqq", so nothing was played.',
    });
    expect(mockPlaylist.sources).toEqual([]);
  });

  test('bad track ids are explained', async () => {
    await expect(run('play_music', { track_ids: [998, 999] })).rejects.toThrow(/search_music/);
    await expect(run('play_music', { track_ids: 'five' })).rejects.toThrow(/list of song ids/);
  });
});

describe('control_playback and now_playing', () => {
  test('pause, resume, next and previous act on the queue and report the song', async () => {
    await run('play_music', { query: 'rahman' });
    expect(queued()).toEqual(['Jai Ho', 'Kun Faya Kun']);

    expect(await run('control_playback', { action: 'pause' })).toMatchObject({ done: true, playing: false });
    expect(await run('control_playback', { action: 'resume' })).toMatchObject({ done: true, playing: true });
    const skipped = await run('control_playback', { action: 'next' });
    expect(songTitle(skipped)).toBe('Kun Faya Kun');
    expect(skipped.place).toBe('2 of 2 in the queue');
    expect(mockPlaylist.lockScreen).toEqual(['Jai Ho', 'Kun Faya Kun']);

    expect(await run('control_playback', { action: 'next' })).toMatchObject({ done: false, message: 'This is the last song in the queue.' });
    expect(songTitle(await run('control_playback', { action: 'previous' }))).toBe('Jai Ho');
  });

  test('now_playing describes the song, its place and what comes next', async () => {
    await run('play_music', { query: 'arijit' });
    const now = await run('now_playing');
    expect(now).toMatchObject({ playing: true, place: '1 of 3 in the queue', shuffle: false, repeat: 'off' });
    expect((now.up_next as string[]).length).toBe(2);
  });

  test('with nothing queued, control_playback says to play something first', async () => {
    await expect(run('control_playback', { action: 'pause' })).rejects.toThrow(/play_music/);
    expect(await run('now_playing')).toEqual({ playing: false, message: 'Nothing is playing and nothing is queued.' });
  });

  test('an unknown action is refused', async () => {
    await run('play_music', { query: 'rahman' });
    await expect(run('control_playback', { action: 'louder' })).rejects.toThrow(/pause, resume, next, previous/);
  });
});
