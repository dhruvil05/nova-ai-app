import { requireOptionalNativeModule } from 'expo';

import { phraseFromFileName, wakeWordFileProblem } from '@/lib/wakeWordFile';
import type { CustomWakeWord } from '@/store/wakeWordStore';

const FOLDER = 'wake-word';

/**
 * Lets the user pick a .ppn file from the Picovoice Console and copies it
 * into Nova's folder, replacing any earlier one. Resolves with the custom
 * wake word, or null if they cancel; throws with a message if the file
 * won't work.
 */
export async function pickWakeWordFile(previous: CustomWakeWord | null): Promise<CustomWakeWord | null> {
  if (!requireOptionalNativeModule('ExpoDocumentPicker')) {
    throw new Error('Choosing a file needs a newer build of Nova than the one installed on this phone.');
  }
  const DocumentPicker = await import('expo-document-picker');
  // .ppn files have no standard type, so any file can be picked and the name is checked instead.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const problem = wakeWordFileProblem(asset.name);
  if (problem) throw new Error(problem);

  const { Directory, File, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  const file = new File(folder, `${Date.now()}-${asset.name.replace(/[^\w.\-]+/g, '_')}`);
  await new File(asset.uri).copy(file);

  if (previous) {
    try {
      const old = new File(previous.path);
      if (old.exists) old.delete();
    } catch {
      // A leftover file is harmless.
    }
  }
  return { path: file.uri, phrase: phraseFromFileName(asset.name) };
}

/** Deletes the custom wake word's file when going back to the built-in word. */
export async function removeWakeWordFile(custom: CustomWakeWord) {
  try {
    const { File } = await import('expo-file-system');
    const file = new File(custom.path);
    if (file.exists) file.delete();
  } catch {
    // A leftover file is harmless.
  }
}
