import { beforeEach, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/db/migrate';
import { folderName, isDue, KEEP, loadAutoBackup, outdated, runAutoBackup, turnOffAutoBackup, turnOnAutoBackup } from '@/services/autoBackup';

import { openTestDatabase } from './sqlite';

// Automatic backups with a pretend folder; making the encrypted file itself is checked on the phone.

const mockFolder = new Map<string, number>();
let mockCopySize = 100;
let mockPassword = '';
jest.mock('@/lib/secrets', () => ({
  getBackupPassword: async () => mockPassword,
  setBackupPassword: async (p: string) => void (mockPassword = p),
}));
jest.mock('@/services/backup', () => ({
  BACKUPS_SUPPORTED: true,
  createBackup: async (_db: unknown, _password: string, _now: Date, name: string) => `file:///db/${name}`,
  deleteBackupCopy: () => {},
}));
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    size: number;
    constructor(path: string) {
      this.name = path.split('/').pop()!;
      // Nova's own copy (file://) is always whole; one in the folder has whatever arrived.
      this.size = path.startsWith('file:') ? 100 : mockFolder.get(this.name)!;
    }
    async copy() {
      mockFolder.set(this.name, mockCopySize);
    }
    delete() {
      mockFolder.delete(this.name);
    }
  }
  class Directory {
    exists = true;
    list() {
      return [...mockFolder.keys()].map((name) => new File(name));
    }
  }
  return { File, Directory };
});

let db: SQLiteDatabase;
beforeEach(async () => {
  mockFolder.clear();
  mockCopySize = 100;
  mockPassword = '';
  db = openTestDatabase();
  await migrate(db);
});

test('due once a calendar day, or after a week', () => {
  const now = new Date(2026, 11, 22, 8, 0);
  expect(isDue({ every: 'daily' }, now)).toBe(true);
  expect(isDue({ every: 'daily', last: new Date(2026, 11, 21, 23, 0).getTime() }, now)).toBe(true);
  expect(isDue({ every: 'daily', last: new Date(2026, 11, 22, 1, 0).getTime() }, now)).toBe(false);
  expect(isDue({ every: 'weekly', last: new Date(2026, 11, 16, 8, 0).getTime() }, now)).toBe(false);
  expect(isDue({ every: 'weekly', last: new Date(2026, 11, 15, 8, 0).getTime() }, now)).toBe(true);
});

test('only Nova’s own automatic backups are ever cleaned up', () => {
  const ours = Array.from({ length: KEEP + 2 }, (_, i) => `nova-auto-2026-12-0${i + 1}.db`);
  expect(outdated([...ours, 'photo.jpg', 'nova-backup-2020-01-01.db'])).toEqual(['nova-auto-2026-12-02.db', 'nova-auto-2026-12-01.db']);
  expect(folderName('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FNova')).toBe('Nova');
});

test('turning on backs up at once, then only when due; turning off stops it', async () => {
  const on = await turnOnAutoBackup(db, 'content://folder', 'daily', 'a good password');
  expect(on?.last).toBeGreaterThan(0);
  expect(mockFolder.size).toBe(1);
  mockFolder.clear();
  await runAutoBackup(db);
  expect(mockFolder.size).toBe(0);
  await runAutoBackup(db, { now: new Date(Date.now() + 86_400_000) });
  expect(mockFolder.size).toBe(1);
  await turnOffAutoBackup(db);
  expect(await loadAutoBackup(db)).toBeNull();
  expect(mockPassword).toBe('');
});

test('a copy that didn’t finish deletes nothing older, is reported, and is tried again', async () => {
  for (let i = 1; i <= KEEP + 1; i++) mockFolder.set(`nova-auto-2020-01-0${i}.db`, 100);
  mockCopySize = 40;
  const failed = await turnOnAutoBackup(db, 'content://folder', 'weekly', 'a good password');
  expect(failed?.error).toMatch(/copy completely/);
  expect(failed?.last).toBeUndefined();
  expect(mockFolder.has('nova-auto-2020-01-01.db')).toBe(true);
  mockCopySize = 100;
  const again = await runAutoBackup(db);
  expect(again?.error).toBeUndefined();
  expect(mockFolder.size).toBe(KEEP);
});
