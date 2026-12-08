import { getTracks, listTracks, type Track } from '@/db/tracksRepo';
import { formatDuration } from '@/lib/format';
import { findSongs } from '@/lib/musicMatch';
import { current, next, pause, playTracks, previous, resume, usePlayer } from '@/services/player';

import { shown, stringInput, type Tool, type ToolInput } from './tool';

/**
 * The AI's music tools (spec §8.2). They use the same player as the Music
 * tab, so whatever the AI starts shows in the mini player and on the lock screen.
 */

const MAX_RESULTS = 10;
/** Most songs queued from one request, so "play everything" stays quick to load. */
const MAX_QUEUE = 500;

/** A song as the model sees it. */
const describe = (track: Track) => ({
  id: track.id,
  title: track.title,
  artist: track.artist ?? 'Unknown artist',
  ...(track.album && { album: track.album }),
  ...(track.durationMs && { length: formatDuration(track.durationMs / 1000) }),
});

const NO_SONGS = 'The music library is empty. The user can add songs in the Music tab: Nova finds the songs on the phone, or they can import audio files.';

/** Player changes arrive a moment later from the native side, so give them time before reporting. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

function nowPlaying() {
  const { queue, index, playing, position, duration, shuffle, repeat } = usePlayer.getState();
  const track = current();
  if (!track) return { playing: false, message: 'Nothing is playing and nothing is queued.' };
  return {
    playing,
    song: describe(track),
    position: `${formatDuration(position)} of ${formatDuration(duration || (track.durationMs ?? 0) / 1000)}`,
    place: `${index + 1} of ${queue.length} in the queue`,
    up_next: queue.slice(index + 1, index + 4).map((t) => `${t.title} – ${t.artist ?? 'Unknown artist'}`),
    shuffle,
    repeat,
  };
}

function trackIds(input: ToolInput): number[] | undefined {
  const value = input.track_ids;
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || !value.every((id) => Number.isInteger(Number(id)))) {
    throw new Error('"track_ids" must be a list of song ids from search_music.');
  }
  return value.slice(0, MAX_QUEUE).map(Number);
}

function booleanInput(input: ToolInput, key: string): boolean | undefined {
  const value = input[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  throw new Error(`"${key}" must be true or false.`);
}

const ACTIONS = ['pause', 'resume', 'next', 'previous'] as const;
type Action = (typeof ACTIONS)[number];

export const musicTools: Tool[] = [
  {
    name: 'search_music',
    description:
      "Searches the user's music library by song title, artist or album, allowing for misspellings. Returns up to 10 songs with ids, best match first. Use it when the user wants to see or choose songs; to just play something, use play_music.",
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Song, artist or album, e.g. "Arijit Singh" or "Kesariya".' } },
      required: ['query'],
    },
    icon: 'music',
    readsOnly: true,
    lockedOk: true,
    label: (input, result) => {
      const found = result && (result.count === 0 ? ' · nothing found' : ` · ${result.count} found`);
      return `Searched music for “${shown(input.query)}”${found || ''}`;
    },
    run: async (input, { db }) => {
      const query = stringInput(input, 'query', { max: 200 });
      const { tracks, exact } = await findSongs(db, query, { limit: MAX_RESULTS });
      if (!tracks.length) {
        const empty = !(await listTracks(db, { limit: 1 })).length;
        return { count: 0, message: empty ? NO_SONGS : `No songs match "${query}".` };
      }
      return {
        count: tracks.length,
        ...(!exact && { note: `Nothing matches "${query}" exactly; these are the closest spellings.` }),
        songs: tracks.map(describe),
      };
    },
  },
  {
    name: 'play_music',
    description:
      'Replaces the queue and starts playing. Give a query (song, artist or album, misspellings allowed) to play the matching songs, best match first, or track_ids from search_music in the order to play them. With neither, plays the whole library shuffled. Use it directly for requests like "play Arijit Singh" or "play some music".',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Song, artist or album to play, e.g. "Arijit Singh".' },
        track_ids: { type: 'array', items: { type: 'integer' }, description: 'Song ids from search_music, in play order.' },
        shuffle: { type: 'boolean', description: 'Play in random order. Defaults to false, or true when playing the whole library.' },
      },
    },
    icon: 'music',
    lockedOk: true,
    label: (input, result) => {
      const what = shown(input.query) || (Array.isArray(input.track_ids) ? 'chosen songs' : 'your library');
      if (!result) return `Playing ${what}`;
      const song = result.now_playing as { title?: string } | undefined;
      return song?.title ? `Playing ${shown(song.title)} · ${result.queued} in queue` : `Couldn't play ${what}`;
    },
    run: async (input, { db }) => {
      const query = stringInput(input, 'query', { required: false, max: 200 });
      const ids = trackIds(input);
      const shuffleInput = booleanInput(input, 'shuffle');

      let tracks: Track[];
      let near = false;
      if (ids?.length) {
        tracks = await getTracks(db, ids);
        if (!tracks.length) throw new Error('None of those track_ids are in the library. Use search_music to find song ids.');
      } else if (query) {
        const found = await findSongs(db, query, { limit: MAX_QUEUE });
        tracks = found.tracks;
        near = !found.exact;
      } else {
        tracks = await listTracks(db, { limit: MAX_QUEUE });
      }
      if (!tracks.length) {
        const empty = !query || !(await listTracks(db, { limit: 1 })).length;
        return { played: false, message: empty ? NO_SONGS : `No songs match "${query}", so nothing was played.` };
      }

      // Playing everything is shuffled unless asked otherwise, starting anywhere; a query or chosen
      // songs play in order, starting with the best match (still first when shuffled).
      const everything = !query && !ids?.length;
      const shuffle = shuffleInput ?? everything;
      await playTracks(tracks, { startAt: everything && shuffle ? Math.floor(Math.random() * tracks.length) : 0, shuffle });
      await settle();
      return {
        played: true,
        now_playing: current() ? describe(current()!) : undefined,
        queued: tracks.length,
        shuffle,
        ...(near && { note: `Nothing matched "${query}" exactly, so the closest spellings are playing. Tell the user what's playing.` }),
      };
    },
  },
  {
    name: 'control_playback',
    description: 'Pauses, resumes, or skips to the next or previous song in the current queue.',
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string', enum: [...ACTIONS], description: 'What to do.' } },
      required: ['action'],
    },
    icon: 'music',
    lockedOk: true,
    label: (input) => {
      const labels: Record<string, string> = { pause: 'Paused music', resume: 'Resumed music', next: 'Skipped to the next song', previous: 'Went back a song' };
      return labels[String(input.action)] ?? 'Controlled music';
    },
    run: async (input) => {
      const action = stringInput(input, 'action', { max: 20 }).toLowerCase() as Action;
      if (!ACTIONS.includes(action)) throw new Error(`"action" must be one of: ${ACTIONS.join(', ')}.`);
      if (!current()) throw new Error('Nothing is queued. Use play_music to start something.');
      const { index, queue, repeat } = usePlayer.getState();
      if (action === 'next' && index >= queue.length - 1 && repeat !== 'all') {
        return { done: false, message: 'This is the last song in the queue.', ...nowPlaying() };
      }
      ({ pause, resume, next, previous })[action]();
      await settle();
      return { done: true, ...nowPlaying() };
    },
  },
  {
    name: 'now_playing',
    description: 'Tells you the song playing (or paused) now, how far in it is, what comes next, and whether shuffle and repeat are on.',
    inputSchema: { type: 'object', properties: {} },
    icon: 'music',
    readsOnly: true,
    lockedOk: true,
    label: () => 'Checked what’s playing',
    run: async () => nowPlaying(),
  },
];
