import type { TrackInput } from '@/db/tracksRepo';

/** The title and artist a file name suggests, for files without tags, such as "Artist - Title.mp3". */
export function tagsFromFileName(name: string): Pick<TrackInput, 'title' | 'artist'> {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length === 2 && parts[0] && parts[1]) return { artist: parts[0], title: parts[1] };
  return { title: base || name, artist: null };
}
