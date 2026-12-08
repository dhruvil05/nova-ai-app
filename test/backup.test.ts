/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SQLiteDatabase } from 'expo-sqlite';

import { addMessage, createConversation, listConversations, listMessages } from '@/db/conversationsRepo';
import { migrate } from '@/db/migrate';
import { createNote, listNotes, searchNotes } from '@/db/notesRepo';
import { getSetting, setSetting } from '@/db/settingsRepo';
import { restoreBackup } from '@/services/backup';

import { openTestDatabase } from './sqlite';

// Restoring runs on node's SQLite, which accepts SQLCipher's KEY syntax and
// ignores the key; making a backup needs sqlcipher_export and is checked on the phone.

jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/unused',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  openDatabaseAsync: async (name: string, _options: unknown, dir: string) => require('./sqlite').openTestDatabase(`${dir}/${name}`),
}));
jest.mock('expo-file-system', () => ({ File: class {} }));

let dir: string;
let db: SQLiteDatabase;
const ALL = { includePrivate: true };

async function makeBackup(name: string, fill: (backup: SQLiteDatabase) => Promise<void>) {
  const backup = openTestDatabase(join(dir, name));
  await fill(backup);
  await backup.closeAsync();
  return `file://${join(dir, name).replace(/\\/g, '/')}`;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nova-backup-')).replace(/\\/g, '/');
  db = openTestDatabase();
  await migrate(db);
  await createNote(db, { title: 'Phone note', body: 'only on this phone', createdBy: 'user' });
  await setSetting(db, 'about_user', 'old');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('restoring a backup', () => {
  test('everything is replaced by the backup, and note search works on what came back', async () => {
    const uri = await makeBackup('nova-backup.db', async (backup) => {
      await migrate(backup);
      await createNote(backup, { title: 'Passport', body: 'renew in March', createdBy: 'user' });
      const chat = await createConversation(backup, 'Trip');
      await addMessage(backup, chat, { role: 'user', text: 'plan my trip' });
      await setSetting(backup, 'about_user', 'from backup');
    });

    await restoreBackup(db, uri, 'a good password');

    expect((await listNotes(db, ALL)).map((n) => n.title)).toEqual(['Passport']);
    expect((await searchNotes(db, 'March', ALL)).map((n) => n.title)).toEqual(['Passport']);
    expect(await searchNotes(db, 'phone', ALL)).toEqual([]);
    const [chat] = await listConversations(db);
    expect(chat.title).toBe('Trip');
    expect((await listMessages(db, chat.id)).map((m) => m.text)).toEqual(['plan my trip']);
    expect(await getSetting(db, 'about_user')).toBe('from backup');
  });

  test('a backup from an older version is brought up to date first', async () => {
    const uri = await makeBackup('old.db', async (backup) => {
      await migrate(backup);
      // Undo migration 7, as if made before files could be hidden from the AI.
      await backup.execAsync('DROP TABLE ai_log; ALTER TABLE files DROP COLUMN hidden_from_ai; PRAGMA user_version = 6');
      await backup.runAsync("INSERT INTO files (name, uri, created_at) VALUES ('cv.pdf', 'file:///cv.pdf', 1)");
    });
    await restoreBackup(db, uri, 'a good password');
    expect(await db.getFirstAsync('SELECT name, hidden_from_ai FROM files')).toEqual({ name: 'cv.pdf', hidden_from_ai: 0 });
  });

  test('a file that isn’t a Nova backup, or is from a newer Nova, changes nothing', async () => {
    const notNova = await makeBackup('other.db', async (backup) => {
      await backup.execAsync('CREATE TABLE photos (id INTEGER); PRAGMA user_version = 3');
    });
    await expect(restoreBackup(db, notNova, 'a good password')).rejects.toThrow(/isn’t a Nova backup/);

    const newer = await makeBackup('newer.db', async (backup) => {
      await migrate(backup);
      await backup.execAsync('PRAGMA user_version = 99');
    });
    await expect(restoreBackup(db, newer, 'a good password')).rejects.toThrow(/newer Nova/);

    expect((await listNotes(db, ALL)).map((n) => n.title)).toEqual(['Phone note']);
  });
});
