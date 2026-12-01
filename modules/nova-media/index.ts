import { requireOptionalNativeModule } from 'expo';

/** A song's tags. Missing tags are null. */
export interface SongTags {
  title: string | null;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
}

/** A song in Android's media index. */
export interface DeviceSong extends SongTags {
  /** content:// URI that the player can open. */
  uri: string;
  title: string;
}

interface NovaMediaModule {
  /** Every song in Android's media index. Needs the audio permission. */
  listSongs(): Promise<DeviceSong[]>;
  /** The tags inside one audio file. */
  readTags(uri: string): Promise<SongTags>;
}

/** Android only, and null on a build made before this module was added. */
export const NovaMedia = requireOptionalNativeModule<NovaMediaModule>('NovaMedia');
