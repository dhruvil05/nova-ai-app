import { requireOptionalNativeModule } from 'expo';
import type { SQLiteDatabase } from 'expo-sqlite';
import { PermissionsAndroid, Platform } from 'react-native';

import { addTrack, deleteTrack, syncDeviceTracks, type Track } from '@/db/tracksRepo';
import { tagsFromFileName } from '@/lib/songName';

import { NovaMedia } from '../../modules/nova-media';

/** Imported songs are copied here, so they stay playable if the original is moved or deleted. */
const FOLDER = 'music';

const NEEDS_NEW_BUILD = 'Music needs a newer build of Nova than the one installed on this phone.';

/** Asks for permission to read the phone's songs. Resolves false if refused. */
async function audioPermission() {
  const permission =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
      : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
  if (await PermissionsAndroid.check(permission)) return true;
  return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}

/**
 * Reads the songs on the phone into the library, adding new ones and
 * removing ones that are gone. Imported songs are untouched.
 */
export async function scanDevice(db: SQLiteDatabase) {
  if (!NovaMedia) throw new Error(NEEDS_NEW_BUILD);
  if (!(await audioPermission())) {
    throw new Error('Nova needs permission to read music on this phone. Allow "Music and audio" for Nova in the phone’s Settings.');
  }
  const songs = await NovaMedia.listSongs();
  return syncDeviceTracks(db, songs);
}

async function musicFolder() {
  const { Directory, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  return folder;
}

/**
 * Lets the user pick audio files, copies them into Nova's folder and adds
 * them to the library with the tags inside them. Resolves with the new
 * tracks, or nothing if the user cancels.
 */
export async function importSongs(db: SQLiteDatabase): Promise<Track[]> {
  // Checked before importing the picker, so an older build shows a message instead of crashing.
  if (!NovaMedia || !requireOptionalNativeModule('ExpoDocumentPicker')) throw new Error(NEEDS_NEW_BUILD);
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];

  const { File } = await import('expo-file-system');
  const folder = await musicFolder();
  const added: Track[] = [];
  for (const [i, asset] of result.assets.entries()) {
    const safeName = asset.name.replace(/[^\w.\- ]+/g, '_');
    const file = new File(folder, `${Date.now()}-${i}-${safeName}`);
    const picked = new File(asset.uri);
    await picked.copy(file);
    try {
      picked.delete();
    } catch {
      // The picker's cache copy is cleaned up by the system anyway.
    }
    const tags = await NovaMedia.readTags(file.uri);
    const fromName = tagsFromFileName(asset.name);
    added.push(
      await addTrack(
        db,
        {
          uri: file.uri,
          title: tags.title ?? fromName.title,
          artist: tags.artist ?? fromName.artist,
          album: tags.album,
          durationMs: tags.durationMs,
        },
        'imported'
      )
    );
  }
  return added;
}

/** Removes an imported song from the library and deletes Nova's copy of it. */
export async function removeImported(db: SQLiteDatabase, track: Track) {
  if (track.source !== 'imported') return;
  await deleteTrack(db, track.id);
  try {
    const { File } = await import('expo-file-system');
    const file = new File(track.uri);
    if (file.exists) file.delete();
  } catch {
    // The row is gone; a leftover file is harmless.
  }
}
