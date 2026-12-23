import { File } from 'expo-file-system';
import { defaultDatabaseDirectory, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { LATEST_VERSION, migrate } from '@/db/migrate';

import { saveRemindersForBackup } from './reminders';

// A backup is a copy of Nova's database encrypted with SQLCipher using a
// password the user chooses (not the phone's key), so it can be restored on
// another phone. Files, photos and songs aren't in it, nor are API keys.

export const MIN_PASSWORD = 8;
export const BACKUPS_SUPPORTED = process.env.EXPO_OS === 'android';

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
const pathOf = (uri: string) => decodeURI(uri.replace(/^file:\/\//, ''));

/** Deletes a backup copy Nova made or was given; it may already be gone. */
export function deleteBackupCopy(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // In the cache folder, which Android clears anyway.
  }
}

/** Makes the encrypted backup file and returns its file:// URI; delete it once shared. */
export async function createBackup(
  db: SQLiteDatabase,
  password: string,
  now = new Date(),
  name = `nova-backup-${now.toISOString().slice(0, 10)}.db`
): Promise<string> {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  await saveRemindersForBackup(db);
  const path = `${defaultDatabaseDirectory}/${name}`;
  const file = new File(`file://${path}`);
  if (file.exists) file.delete();
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  await db.execAsync(`ATTACH DATABASE ${quote(path)} AS backup KEY ${quote(password)}`);
  try {
    await db.execAsync("SELECT sqlcipher_export('backup')");
    await db.execAsync(`PRAGMA backup.user_version = ${Number(version)}`);
  } finally {
    await db.execAsync('DETACH DATABASE backup');
  }
  return file.uri;
}

/** Tables restored row by row: not full-text indexes, which their triggers rebuild. */
async function dataTables(db: SQLiteDatabase) {
  const rows = await db.getAllAsync<{ name: string; sql: string }>(
    "SELECT name, sql FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid"
  );
  const virtual = rows.filter((r) => /^CREATE VIRTUAL/i.test(r.sql)).map((r) => r.name);
  return rows.map((r) => r.name).filter((name) => !virtual.some((v) => name === v || name.startsWith(`${v}_`)));
}

/**
 * Replaces everything in Nova's database with the backup at `uri`. The
 * backup is checked and brought up to date first, and the replacement is one
 * transaction, so a wrong password or a bad file changes nothing.
 */
export async function restoreBackup(db: SQLiteDatabase, uri: string, password: string) {
  const path = pathOf(uri);
  const slash = path.lastIndexOf('/');
  const backup = await openDatabaseAsync(path.slice(slash + 1), undefined, path.slice(0, slash));
  try {
    await backup.execAsync(`PRAGMA key = ${quote(password)}`);
    try {
      await backup.getFirstAsync('SELECT count(*) FROM sqlite_master');
    } catch {
      throw new Error('Wrong password, or this isn’t a Nova backup.');
    }
    const version = (await backup.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    const tables = await backup.getAllAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name IN ('settings', 'notes', 'conversations')");
    if (version < 1 || tables.length < 3) throw new Error('This isn’t a Nova backup.');
    if (version > LATEST_VERSION) throw new Error('This backup was made by a newer Nova. Update Nova first.');
    // An older backup gets the same columns as this version before it's copied in.
    await migrate(backup);
  } finally {
    await backup.closeAsync();
  }

  await db.execAsync(`ATTACH DATABASE ${quote(path)} AS restored KEY ${quote(password)}`);
  try {
    const tables = await dataTables(db);
    await db.execAsync('BEGIN');
    try {
      // Rows reference each other (messages → chats); checked once everything is in.
      await db.execAsync('PRAGMA defer_foreign_keys = ON');
      for (const table of tables) await db.execAsync(`DELETE FROM main."${table}"`);
      for (const table of tables) await db.execAsync(`INSERT INTO main."${table}" SELECT * FROM restored."${table}"`);
      await db.execAsync('COMMIT');
    } catch (error) {
      await db.execAsync('ROLLBACK');
      throw error;
    }
  } finally {
    await db.execAsync('DETACH DATABASE restored');
  }
}
