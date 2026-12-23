import type { SQLiteDatabase } from 'expo-sqlite';

import { addFile, deleteFileRow, listPendingFiles, MIME, renameFile as renameFileRow, setExtraction, type FileSummary } from '@/db/filesRepo';
import { useFilesStore } from '@/store/filesStore';

// Web preview stand-in: files are kept in the database as data URIs (keep test
// files small), text files are read, and PDF and Word text needs the Android app.

const changed = () => useFilesStore.getState().changed();
const ANDROID_ONLY = 'Reading text from PDF and Word files works in the Android app, not the web preview.';

function decodeBase64Text(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const toDataUri = (text: string, mimeType: string) =>
  `data:${mimeType};base64,${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}`;

export async function importFiles(db: SQLiteDatabase): Promise<FileSummary[]> {
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({ type: [MIME.pdf, MIME.docx, MIME.txt, 'text/markdown'], multiple: true, base64: true });
  if (result.canceled) return [];
  const added: FileSummary[] = [];
  for (const asset of result.assets) {
    if (!asset.base64) continue;
    const base64 = asset.base64.replace(/^data:[^,]*,/, '');
    added.push(await addFile(db, { name: asset.name, uri: `data:${asset.mimeType ?? 'application/octet-stream'};base64,${base64}`, mimeType: asset.mimeType ?? null, size: asset.size ?? null }));
  }
  changed();
  void readPendingFiles(db);
  return added;
}

export async function readFileText(db: SQLiteDatabase, file: FileSummary) {
  if (file.kind === 'txt') {
    try {
      await setExtraction(db, file.id, { status: 'done', text: decodeBase64Text(file.uri.slice(file.uri.indexOf(',') + 1)) });
    } catch (error) {
      await setExtraction(db, file.id, { status: 'failed', error: `Couldn't read this file: ${error instanceof Error ? error.message : error}` });
    }
  } else {
    await setExtraction(db, file.id, { status: 'failed', error: ANDROID_ONLY });
  }
  changed();
}

export async function readPendingFiles(db: SQLiteDatabase) {
  for (const file of await listPendingFiles(db)) await readFileText(db, file);
}

export async function saveTextFile(db: SQLiteDatabase, name: string, content: string, createdBy: 'user' | 'ai' = 'user') {
  const fullName = /\.(txt|md)$/i.test(name) ? name : `${name}.txt`;
  const mimeType = fullName.toLowerCase().endsWith('.md') ? 'text/markdown' : MIME.txt;
  const saved = await addFile(db, { name: fullName, uri: toDataUri(content, mimeType), mimeType, size: content.length, createdBy, text: content });
  changed();
  return saved;
}

export async function openFile(_file: FileSummary) {
  throw new Error('Opening files in another app works in the Android app, not the web preview.');
}

export async function shareFile(_file: FileSummary) {
  throw new Error('Sharing files works in the Android app, not the web preview.');
}

export async function renameFile(db: SQLiteDatabase, id: number, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A file needs a name.');
  await renameFileRow(db, id, trimmed.slice(0, 200));
  changed();
}

export async function deleteFile(db: SQLiteDatabase, id: number) {
  await deleteFileRow(db, id);
  changed();
}

export async function addFiles(): Promise<FileSummary[]> {
  throw new Error('Sharing to Nova works on the phone, not in the web preview.');
}
