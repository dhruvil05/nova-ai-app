import { requireOptionalNativeModule } from 'expo';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  addFile,
  deleteFileRow,
  getFile,
  listPendingFiles,
  MIME,
  renameFile as renameFileRow,
  setExtraction,
  type FileSummary,
} from '@/db/filesRepo';
import { useFilesStore } from '@/store/filesStore';

import { NovaDocs, type ExtractedText } from '../../modules/nova-docs';

/**
 * Files (spec §10.3): imported PDF, DOCX and TXT files are copied into
 * Nova's own folder and their text is read once, right after import, so
 * the AI can read them later with any provider.
 */

const FOLDER = 'files';
const NEEDS_NEW_BUILD = 'Files need a newer build of Nova than the one installed on this phone.';
const NO_TEXT_FOUND = 'No text found, even reading the page images. The scan may be too blurry, or in a script Nova can’t read yet (it reads English and Hindi).';
const OCR_NEEDS_BUILD = 'This looks like a scan. Reading text from scans needs Nova 0.6.0 or newer.';

const changed = () => useFilesStore.getState().changed();

async function filesFolder() {
  const { Directory, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  return folder;
}

/** A file name safe to store on disk, keeping its extension. */
const safeName = (name: string) => name.replace(/[^\w.\- ()]+/g, '_').slice(-120) || 'file';

/**
 * Lets the user pick PDF, Word and text files, copies them into Nova's
 * folder and starts reading their text in the background. Resolves with
 * the new files (still being read), or nothing if the user cancels.
 */
export async function importFiles(db: SQLiteDatabase): Promise<FileSummary[]> {
  if (!requireOptionalNativeModule('ExpoDocumentPicker')) throw new Error(NEEDS_NEW_BUILD);
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({
    type: [MIME.pdf, MIME.docx, MIME.txt, 'text/markdown', 'image/jpeg', 'image/png', 'image/webp'],
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];
  return addFiles(db, result.assets.map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, size: asset.size })));
}

/** Moves files another part of Nova received (picked or shared, in the cache) into Files and starts reading their text. */
export async function addFiles(
  db: SQLiteDatabase,
  sources: { uri: string; name: string; mimeType: string | null; size?: number }[]
): Promise<FileSummary[]> {
  const { File } = await import('expo-file-system');
  const folder = await filesFolder();
  const added: FileSummary[] = [];
  for (const [i, asset] of sources.entries()) {
    const file = new File(folder, `${Date.now()}-${i}-${safeName(asset.name)}`);
    const picked = new File(asset.uri);
    await picked.copy(file);
    try {
      picked.delete();
    } catch {
      // The cache copy is cleaned up by the system anyway.
    }
    added.push(await addFile(db, { name: asset.name, uri: file.uri, mimeType: asset.mimeType, size: file.size ?? asset.size ?? null }));
  }
  changed();
  void readPendingFiles(db);
  return added;
}

async function record(db: SQLiteDatabase, file: FileSummary, result: ExtractedText, empty: string) {
  if (result.error) await setExtraction(db, file.id, { status: 'failed', error: result.error, pages: result.pages });
  else if (!result.text.trim()) await setExtraction(db, file.id, { status: 'failed', error: empty, pages: result.pages });
  else await setExtraction(db, file.id, { status: 'done', text: result.text, pages: result.pages });
}

/** Reads the text of one file and records it. Never throws: problems are recorded on the file. */
export async function readFileText(db: SQLiteDatabase, file: FileSummary) {
  try {
    if (file.kind === 'txt') {
      const { File } = await import('expo-file-system');
      const text = await new File(file.uri).text();
      await setExtraction(db, file.id, { status: 'done', text });
    } else if (file.kind === 'pdf' || file.kind === 'docx') {
      if (!NovaDocs) {
        await setExtraction(db, file.id, { status: 'failed', error: 'Reading PDF and Word files needs a newer build of Nova.' });
      } else {
        let result = await NovaDocs.extractText(file.uri, file.kind);
        // A PDF with no text layer is a scan: read its page images instead.
        const scanned = file.kind === 'pdf' && !result.error && !result.text.trim();
        if (scanned && NovaDocs.recognizeText) result = await NovaDocs.recognizeText(file.uri, 'pdf');
        await record(db, file, result, scanned && !NovaDocs.recognizeText ? OCR_NEEDS_BUILD : scanned ? NO_TEXT_FOUND : 'This document has no text.');
      }
    } else if (file.kind === 'image') {
      if (!NovaDocs?.recognizeText) await setExtraction(db, file.id, { status: 'failed', error: 'Reading text from photos needs Nova 0.6.0 or newer.' });
      else await record(db, file, await NovaDocs.recognizeText(file.uri, 'image'), 'No text found in this photo.');
    } else {
      await setExtraction(db, file.id, { status: 'failed', error: 'Nova can only read text from PDF, Word (.docx) and text files, and photos.' });
    }
  } catch (error) {
    await setExtraction(db, file.id, { status: 'failed', error: `Couldn't read this file: ${error instanceof Error ? error.message : error}` });
  }
  changed();
}

let reading: Promise<void> | null = null;

/**
 * Reads every file still waiting for its text, one at a time. Also run at
 * startup, for files imported just before Nova was closed.
 */
export function readPendingFiles(db: SQLiteDatabase): Promise<void> {
  reading ??= (async () => {
    try {
      // Loop until none are left, so files imported while this runs are read too.
      for (let pending = await listPendingFiles(db); pending.length; pending = await listPendingFiles(db)) {
        for (const file of pending) await readFileText(db, file);
      }
    } finally {
      reading = null;
    }
  })();
  return reading;
}

/** Saves text as a new .txt (or .md) file in Files, such as one the AI wrote. */
export async function saveTextFile(db: SQLiteDatabase, name: string, content: string, createdBy: 'user' | 'ai' = 'user') {
  const { File } = await import('expo-file-system');
  const fullName = /\.(txt|md)$/i.test(name) ? name : `${name}.txt`;
  const folder = await filesFolder();
  const file = new File(folder, `${Date.now()}-${safeName(fullName)}`);
  file.create();
  await file.write(content);
  const saved = await addFile(db, {
    name: fullName,
    uri: file.uri,
    mimeType: fullName.toLowerCase().endsWith('.md') ? 'text/markdown' : MIME.txt,
    size: file.size ?? content.length,
    createdBy,
    text: content,
  });
  changed();
  return saved;
}

/** Opens a file in another app on the phone, such as a PDF viewer. */
export async function openFile(file: FileSummary) {
  const { File } = await import('expo-file-system');
  const copy = new File(file.uri);
  const options = { mimeType: file.mimeType ?? undefined, title: file.name };
  if (!(await copy.canPreview(options))) {
    const what = file.kind === 'pdf' ? 'PDF' : file.kind === 'docx' ? 'Word' : 'these';
    throw new Error(`No app on this phone can open ${what} files. Try Share instead.`);
  }
  // Opens the phone's viewer and lets it read Nova's private copy.
  await copy.preview(options);
}

/** Shows the phone's share sheet for a file. */
export async function shareFile(file: FileSummary) {
  if (!requireOptionalNativeModule('ExpoSharing')) throw new Error(NEEDS_NEW_BUILD);
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(file.uri, { mimeType: file.mimeType ?? undefined, dialogTitle: file.name });
}

export async function renameFile(db: SQLiteDatabase, id: number, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A file needs a name.');
  await renameFileRow(db, id, trimmed.slice(0, 200));
  changed();
}

/** Deletes a file and Nova's copy of it. */
export async function deleteFile(db: SQLiteDatabase, id: number) {
  const file = await getFile(db, id);
  if (!file) return;
  await deleteFileRow(db, id);
  try {
    const { File } = await import('expo-file-system');
    const copy = new File(file.uri);
    if (copy.exists) copy.delete();
  } catch {
    // The row is gone; a leftover file is harmless.
  }
  changed();
}
