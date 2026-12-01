import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import type { Track } from '@/db/tracksRepo';

import { FakePlaylist } from './fakePlaylist';

// The player (src/services/player.ts) against a fake expo-audio playlist
// (test/fakePlaylist.ts) that reports its status after every change.

let mockPlaylist: FakePlaylist;

jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock('@/services/loadAudio', () => ({
  loadAudio: async () => ({ setAudioModeAsync: async () => {}, createAudioPlaylist: () => mockPlaylist }),
}));

type Player = typeof import('@/services/player');
let player: Player;

const track = (id: number, title: string): Track => ({
  id,
  uri: `content://media/external/audio/media/${id}`,
  title,
  artist: null,
  album: null,
  durationMs: 180_000,
  source: 'device',
  addedAt: 0,
});
const SONGS = ['Ae Dil', 'Bulleya', 'Channa', 'Dil Diyan', 'Ek Din', 'Firse', 'Gerua', 'Hawayein'].map((title, i) => track(i + 1, title));

/** The titles the playlist would play, in order. */
const playlistTitles = () => mockPlaylist.sources.map((s) => SONGS.find((t) => t.uri === s.uri)!.title);
const state = () => player.usePlayer.getState();
const nowPlaying = () => playlistTitles()[mockPlaylist.currentIndex];

beforeEach(() => {
  mockPlaylist = new FakePlaylist();
  // A fresh module each test, so the player creates a fresh playlist.
  jest.isolateModules(() => {
    player = require('@/services/player');
  });
});

describe('playing a list', () => {
  test('plays from the chosen song, in order', async () => {
    await player.playTracks(SONGS, { startAt: 2 });
    expect(nowPlaying()).toBe('Channa');
    expect(playlistTitles()).toEqual(SONGS.map((t) => t.title));
    expect(state().index).toBe(2);
    expect(mockPlaylist.lockScreen).toEqual(['Channa']);
  });

  test('shuffled, the chosen song plays first and every song is there once', async () => {
    await player.playTracks(SONGS, { startAt: 5, shuffle: true });
    expect(nowPlaying()).toBe('Firse');
    expect(mockPlaylist.currentIndex).toBe(0);
    expect([...playlistTitles()].sort()).toEqual(SONGS.map((t) => t.title));
    expect(state().queue.map((t) => t.title)).toEqual(playlistTitles());
  });

  test('a song changing on its own (lock screen, headphones, song ended) updates Nova and the lock screen', async () => {
    await player.playTracks(SONGS);
    mockPlaylist.next();
    expect(state().index).toBe(1);
    expect(player.current()?.title).toBe('Bulleya');
    expect(mockPlaylist.lockScreen).toEqual(['Ae Dil', 'Bulleya']);
  });
});

describe('turning shuffle on and off while a song plays', () => {
  test('the song keeps playing, the rest is reordered, and Nova agrees with the playlist', async () => {
    await player.playTracks(SONGS, { startAt: 4 });

    player.setShuffle(true);
    expect(nowPlaying()).toBe('Ek Din');
    expect(mockPlaylist.currentIndex).toBe(0);
    expect(state().queue.map((t) => t.title)).toEqual(playlistTitles());
    expect(state().index).toBe(0);

    player.setShuffle(false);
    expect(playlistTitles()).toEqual(SONGS.map((t) => t.title));
    expect(mockPlaylist.currentIndex).toBe(4);
    expect(state().index).toBe(4);
    expect(player.current()?.title).toBe('Ek Din');

    expect(mockPlaylist.interruptions).toBe(0);
    expect(mockPlaylist.playing).toBe(true);
  });

  test('the lock screen never shows another song while the queue is rebuilt', async () => {
    await player.playTracks(SONGS, { startAt: 4 });
    player.setShuffle(true);
    player.setShuffle(false);
    player.setShuffle(true);
    expect(mockPlaylist.lockScreen).toEqual(['Ek Din']);
  });

  test('next after shuffling plays the next song in the shuffled order', async () => {
    await player.playTracks(SONGS, { startAt: 3 });
    player.setShuffle(true);
    const expected = state().queue[1].title;
    player.next();
    expect(nowPlaying()).toBe(expected);
    expect(player.current()?.title).toBe(expected);
  });

  test('with nothing playing, shuffle applies to the next list played', async () => {
    player.setShuffle(true);
    expect(state().shuffle).toBe(true);
    await player.playTracks(SONGS, { startAt: 6 });
    expect(nowPlaying()).toBe('Gerua');
    expect(mockPlaylist.currentIndex).toBe(0);
  });
});

describe('repeat', () => {
  test('maps to the playlist loop modes', async () => {
    await player.playTracks(SONGS);
    player.setRepeat('all');
    expect(mockPlaylist.loop).toBe('all');
    player.setRepeat('one');
    expect(mockPlaylist.loop).toBe('single');
    player.setRepeat('off');
    expect(mockPlaylist.loop).toBe('none');
  });
});
