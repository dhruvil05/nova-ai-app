import type { SQLiteDatabase } from 'expo-sqlite';

import { addTrack, deleteTrack, type Track } from '@/db/tracksRepo';
import { tagsFromFileName } from '@/lib/songName';

// Web preview stand-in: there is no phone library to read, and imported
// songs are kept inside the database as data URIs, so keep test files small.

export async function scanDevice(_db: SQLiteDatabase): Promise<{ added: number; removed: number; total: number }> {
  throw new Error('Songs on the phone can only be read in the Android app. Import a file to try the player here.');
}

export async function importSongs(db: SQLiteDatabase): Promise<Track[]> {
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, base64: true });
  if (result.canceled) return [];
  const added: Track[] = [];
  for (const asset of result.assets) {
    if (!asset.base64) continue;
    const uri = asset.base64.startsWith('data:') ? asset.base64 : `data:${asset.mimeType ?? 'audio/mpeg'};base64,${asset.base64}`;
    added.push(await addTrack(db, { uri, ...tagsFromFileName(asset.name) }, 'imported'));
  }
  return added;
}

export async function removeImported(db: SQLiteDatabase, track: Track) {
  if (track.source === 'imported') await deleteTrack(db, track.id);
}
