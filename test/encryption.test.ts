import { beforeEach, describe, expect, jest, test } from '@jest/globals';

// SQLCipher isn't in node's SQLite, so these check the steps against a fake
// database; the real encryption is checked on the phone.

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
}));
jest.mock('expo-crypto', () => ({ getRandomBytesAsync: async (n: number) => new Uint8Array(n).fill(0xab) }));
let mockPlainExists = true;
jest.mock('expo-file-system', () => ({
  File: class {
    mockUri: string;
    constructor(uri: string) {
      this.mockUri = uri;
    }
    get exists() {
      return this.mockUri.endsWith('/nova.db') && mockPlainExists;
    }
  },
}));

let mockLog: string[];
let mockHasCipher = true;
const mockDb = () => ({
  execAsync: async (sql: string) => void mockLog.push(sql),
  getFirstAsync: async (sql: string) => {
    mockLog.push(sql);
    if (sql === 'PRAGMA cipher_version') return mockHasCipher ? { cipher_version: '4.6.1' } : null;
    if (sql === 'PRAGMA user_version') return { user_version: 7 };
    return { 'count(*)': 1 };
  },
  closeAsync: async () => void mockLog.push('close'),
});
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/data/files/SQLite',
  openDatabaseAsync: async (name: string) => (mockLog.push(`open ${name}`), mockDb()),
  deleteDatabaseAsync: async (name: string) => void mockLog.push(`delete ${name}`),
}));

process.env.EXPO_OS = 'android';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { databaseKey, encryptOldDatabase, unlockDatabase } = require('@/db/encryption') as typeof import('@/db/encryption');
const KEY = 'ab'.repeat(32);

beforeEach(() => {
  mockStore.clear();
  mockLog = [];
  mockHasCipher = true;
  mockPlainExists = true;
});

describe('database encryption', () => {
  test('the key is random, made once and kept in the secure store', async () => {
    expect(await databaseKey()).toBe(KEY);
    mockStore.set('nova_db_key', 'c'.repeat(64));
    expect(await databaseKey()).toBe('c'.repeat(64));
  });

  test('the key is set before anything is read, and a build without SQLCipher is refused', async () => {
    await unlockDatabase(mockDb() as never);
    expect(mockLog[0]).toBe(`PRAGMA key = "x'${KEY}'"`);
    mockHasCipher = false;
    await expect(unlockDatabase(mockDb() as never)).rejects.toThrow(/can't encrypt/);
  });

  test('the old plain database is copied into the encrypted one, with its version, then deleted', async () => {
    await encryptOldDatabase();
    expect(mockLog).toEqual([
      'open nova.db',
      'PRAGMA cipher_version',
      'PRAGMA user_version',
      'delete nova-secure.db',
      `ATTACH DATABASE '/data/files/SQLite/nova-secure.db' AS secure KEY "x'${KEY}'"`,
      "SELECT sqlcipher_export('secure')",
      'PRAGMA secure.user_version = 7',
      'DETACH DATABASE secure',
      'close',
      'delete nova.db',
    ]);
  });

  test('without SQLCipher the old database is kept, not deleted', async () => {
    mockHasCipher = false;
    await expect(encryptOldDatabase()).rejects.toThrow(/can't encrypt/);
    expect(mockLog).not.toContain('delete nova.db');
  });

  test('nothing to convert on a new install', async () => {
    mockPlainExists = false;
    await encryptOldDatabase();
    expect(mockLog).toEqual([]);
  });
});
