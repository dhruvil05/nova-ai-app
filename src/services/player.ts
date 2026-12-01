import { requireOptionalNativeModule } from 'expo';
import type { AudioMetadata, AudioPlaylist, AudioPlaylistStatus } from 'expo-audio';
import { create } from 'zustand';

import type { Track } from '@/db/tracksRepo';

import { loadAudio } from './loadAudio';

/**
 * The music player (spec §10.2): one expo-audio playlist for the whole app.
 * The Music screens and the AI's music tools both go through these functions.
 */

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  /** The songs in play order (already shuffled, if shuffle was on). */
  queue: Track[];
  /** Index in `queue` of the current song, or -1 when nothing is loaded. */
  index: number;
  playing: boolean;
  /** Position and length of the current song, in seconds. */
  position: number;
  duration: number;
  repeat: RepeatMode;
  /** Whether the queue is in shuffled order. Also applies to the next list played. */
  shuffle: boolean;
  /** The songs in the order they were chosen, to go back to when shuffle is turned off. */
  original: Track[];
  error: string | null;
}

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  index: -1,
  playing: false,
  position: 0,
  duration: 0,
  repeat: 'off',
  shuffle: false,
  original: [],
  error: null,
}));

const LOOP = { off: 'none', all: 'all', one: 'single' } as const;

let playlist: AudioPlaylist | null = null;

async function getPlaylist() {
  if (playlist) return playlist;
  if (process.env.EXPO_OS !== 'web' && !requireOptionalNativeModule('ExpoAudio')) {
    throw new Error('Music needs a newer build of Nova than the one installed on this phone.');
  }
  const { createAudioPlaylist, setAudioModeAsync } = await loadAudio();
  // Music takes over from other apps' audio for good (they don't resume over it), keeps playing
  // with the screen off, and pauses for a call, carrying on afterwards.
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMixPersistent' });
  playlist = createAudioPlaylist({ loop: LOOP[usePlayer.getState().repeat], updateInterval: 500 });
  playlist.addListener('playlistStatusUpdate', onStatus);
  return playlist;
}

/** What the lock screen and notification show for a song. */
function lockScreenInfo(track: Track): AudioMetadata {
  return { title: track.title, artist: track.artist ?? 'Unknown artist', albumTitle: track.album ?? undefined };
}

/** The song the lock screen shows, so its details are sent again only when the song changes. */
let shownUri: string | null = null;

function showOnLockScreen(track: Track | undefined) {
  if (!playlist || !track || track.uri === shownUri) return;
  shownUri = track.uri;
  playlist.updateLockScreenMetadata(lockScreenInfo(track));
}

function onStatus(status: AudioPlaylistStatus) {
  const { queue } = usePlayer.getState();
  // While the queue is being rebuilt (a new list, or shuffle turned on or off) the playlist
  // reports positions in a half-built list; those say nothing about which song is playing.
  const settled = status.trackCount === queue.length;
  if (!settled) {
    usePlayer.setState({ playing: status.playing });
    return;
  }
  // Songs can change with nobody in the app (lock screen, headphones, the end of a song).
  showOnLockScreen(queue[status.currentIndex]);
  usePlayer.setState({
    index: status.trackCount ? status.currentIndex : -1,
    playing: status.playing,
    position: status.currentTime,
    duration: status.duration || (queue[status.currentIndex]?.durationMs ?? 0) / 1000,
  });
}

/** A shuffled copy, Fisher–Yates. */
function shuffled<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** The songs in shuffled order with `first` at the front. */
function shuffleAround(tracks: Track[], first: Track) {
  return [first, ...shuffled(tracks.filter((track) => track !== first))];
}

/**
 * Replaces the queue with these songs and starts playing from `startAt`.
 * Shuffle (by default, whatever it is now) puts the rest in random order
 * after it. The lock screen, notification and headphone buttons control it.
 */
export async function playTracks(tracks: Track[], { startAt = 0, shuffle }: { startAt?: number; shuffle?: boolean } = {}) {
  if (!tracks.length) return;
  try {
    const player = await getPlaylist();
    const shuffleOn = shuffle ?? usePlayer.getState().shuffle;
    const first = tracks[Math.min(Math.max(startAt, 0), tracks.length - 1)];
    const queue = shuffleOn ? shuffleAround(tracks, first) : tracks;
    const start = queue.indexOf(first);
    // The new queue is recorded first, so the playlist's reports while it's rebuilt are matched against it.
    usePlayer.setState({
      queue,
      original: tracks,
      shuffle: shuffleOn,
      index: start,
      position: 0,
      duration: (first.durationMs ?? 0) / 1000,
      error: null,
    });
    shownUri = first.uri;
    player.pause();
    player.clear();
    // The chosen song goes in first and the rest around it, so the playlist's position always
    // points at it; adding in order and then skipping would briefly report the first song.
    player.add({ uri: first.uri });
    for (let i = 0; i < start; i++) player.insert({ uri: queue[i].uri }, i);
    for (let i = start + 1; i < queue.length; i++) player.add({ uri: queue[i].uri });
    player.play();
    // Keeps playing with the screen off: Android stops background audio after a few minutes without these controls.
    player.setActiveForLockScreen(true, lockScreenInfo(first), { showNextTrack: true, showPreviousTrack: true });
  } catch (error) {
    usePlayer.setState({ error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/** Plays the song at this place in the queue. */
export function playAt(index: number) {
  if (!playlist || index < 0 || index >= usePlayer.getState().queue.length) return;
  playlist.skipTo(index);
  playlist.play();
}

/**
 * Turns shuffle on or off without stopping the song that's playing: the
 * rest of the queue is shuffled, or put back in its original order.
 */
export function setShuffle(on: boolean) {
  const { queue, original, index } = usePlayer.getState();
  const current = queue[index];
  if (!playlist || !current) {
    usePlayer.setState({ shuffle: on });
    return;
  }
  const next = on ? shuffleAround(original, current) : original;
  const at = next.indexOf(current);
  usePlayer.setState({ shuffle: on, queue: next, index: at });
  // Everything but the current song goes, then the rest goes back around it in the new order.
  for (let i = queue.length - 1; i >= 0; i--) if (i !== index) playlist.remove(i);
  for (let i = 0; i < at; i++) playlist.insert({ uri: next[i].uri }, i);
  for (let i = at + 1; i < next.length; i++) playlist.add({ uri: next[i].uri });
}

export function pause() {
  playlist?.pause();
}

export function resume() {
  if (playlist && usePlayer.getState().queue.length) playlist.play();
}

export function togglePlay() {
  if (usePlayer.getState().playing) pause();
  else resume();
}

export function next() {
  playlist?.next();
}

/** Back to the start of the song, or to the previous song if it has only just begun. */
export function previous() {
  if (!playlist) return;
  if (usePlayer.getState().position > 3) void playlist.seekTo(0);
  else playlist.previous();
}

export async function seekTo(seconds: number) {
  await playlist?.seekTo(Math.max(0, seconds));
}

export function setRepeat(repeat: RepeatMode) {
  usePlayer.setState({ repeat });
  if (playlist) playlist.loop = LOOP[repeat];
}

/** The song playing (or paused) now, if any. */
export function current(): Track | null {
  const { queue, index } = usePlayer.getState();
  return queue[index] ?? null;
}

/** Music volume while Nova listens or speaks in a voice conversation, so it can hear and be heard. */
const DUCKED_VOLUME = 0.2;

/** Lowers the music (true) or brings it back to full volume (false). */
export function duckMusic(on: boolean) {
  if (playlist) playlist.volume = on ? DUCKED_VOLUME : 1;
}

/** Stops and forgets the queue, for example after the current song was removed. */
export function stopPlayback() {
  playlist?.pause();
  playlist?.clear();
  playlist?.setActiveForLockScreen(false);
  shownUri = null;
  usePlayer.setState({ queue: [], original: [], index: -1, playing: false, position: 0, duration: 0 });
}
