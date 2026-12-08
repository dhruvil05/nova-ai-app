import { beforeEach, describe, expect, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { addFile, deleteFileRow, fileKind, getFile, listFiles, listPendingFiles, MIME, renameFile, setExtraction } from '@/db/filesRepo';
import { migrate } from '@/db/migrate';

import { openTestDatabase } from './sqlite';

let db: SQLiteDatabase;

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
});

const add = (name: string, extra: Partial<Parameters<typeof addFile>[1]> = {}) =>
  addFile(db, { name, uri: `file:///data/files/${name}`, mimeType: null, size: 1000, ...extra });

describe('file kinds', () => {
  test('come from the type, or the name when the type is missing', () => {
    expect(fileKind('Resume.pdf', null)).toBe('pdf');
    expect(fileKind('scan', MIME.pdf)).toBe('pdf');
    expect(fileKind('Offer letter.DOCX', null)).toBe('docx');
    expect(fileKind('notes.md', null)).toBe('txt');
    expect(fileKind('list', 'text/plain')).toBe('txt');
    expect(fileKind('photo.jpg', 'image/jpeg')).toBe('image');
    expect(fileKind('Scan.PNG', null)).toBe('image');
    expect(fileKind('song.mp3', 'audio/mpeg')).toBe('other');
  });
});

describe('reading text', () => {
  test('a new import waits for its text; recording it makes it searchable', async () => {
    const file = await add('Resume.pdf', { mimeType: MIME.pdf });
    expect(file).toMatchObject({ kind: 'pdf', status: 'pending', textLength: 0, createdBy: 'user' });
    expect((await listPendingFiles(db)).map((f) => f.id)).toEqual([file.id]);

    await setExtraction(db, file.id, { status: 'done', text: 'Ravi Patel. Five years of React Native.', pages: 2 });
    const read = await getFile(db, file.id);
    expect(read).toMatchObject({ status: 'done', pages: 2, textLength: 39, text: 'Ravi Patel. Five years of React Native.' });
    expect(await listPendingFiles(db)).toEqual([]);
    expect((await listFiles(db, { query: 'react native' })).map((f) => f.name)).toEqual(['Resume.pdf']);
  });

  test('a failure keeps its reason, such as a scanned PDF', async () => {
    const file = await add('Scan.pdf');
    await setExtraction(db, file.id, { status: 'failed', error: 'No text found.', pages: 3 });
    expect(await getFile(db, file.id)).toMatchObject({ status: 'failed', error: 'No text found.', text: null, pages: 3 });
  });

  test('a file saved with its text, like one the AI wrote, is ready at once', async () => {
    const file = await add('Leave application.txt', { createdBy: 'ai', text: 'Dear Sir,' });
    expect(file).toMatchObject({ status: 'done', createdBy: 'ai', textLength: 9 });
    expect(await listPendingFiles(db)).toEqual([]);
  });
});

describe('listing and searching', () => {
  beforeEach(async () => {
    const resume = await add('Resume.pdf');
    await setExtraction(db, resume.id, { status: 'done', text: 'Worked on the electricity billing app.' });
    const bill = await add('Electricity bill March.pdf');
    await setExtraction(db, bill.id, { status: 'done', text: 'Torrent Power. Amount due 1,240.' });
    await add('Leave application.txt', { createdBy: 'ai', text: 'Dear Sir, I request leave.' });
  });

  test('every word must appear in the name or the text, and name matches come first', async () => {
    expect((await listFiles(db, { query: 'electricity' })).map((f) => f.name)).toEqual(['Electricity bill March.pdf', 'Resume.pdf']);
    expect((await listFiles(db, { query: 'torrent 1,240' })).map((f) => f.name)).toEqual(['Electricity bill March.pdf']);
    expect(await listFiles(db, { query: 'electricity leave' })).toEqual([]);
  });

  test('name-only search ignores the text inside', async () => {
    expect((await listFiles(db, { query: 'electricity', nameOnly: true })).map((f) => f.name)).toEqual(['Electricity bill March.pdf']);
  });

  test('can show only the files Nova wrote', async () => {
    expect((await listFiles(db, { createdBy: 'ai' })).map((f) => f.name)).toEqual(['Leave application.txt']);
  });

  test('wildcards are searched for literally', async () => {
    expect(await listFiles(db, { query: '%' })).toEqual([]);
  });

  test('the list leaves out the text itself', async () => {
    const [first] = await listFiles(db);
    expect('text' in first).toBe(false);
    expect(first.textLength).toBeGreaterThan(0);
  });
});

describe('renaming and deleting', () => {
  test('rename changes the name only; delete removes the row', async () => {
    const file = await add('scan_0001.pdf');
    await renameFile(db, file.id, 'Passport.pdf');
    expect(await getFile(db, file.id)).toMatchObject({ name: 'Passport.pdf', uri: 'file:///data/files/scan_0001.pdf' });
    await deleteFileRow(db, file.id);
    expect(await getFile(db, file.id)).toBeNull();
  });
});
