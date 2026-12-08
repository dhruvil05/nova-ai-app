import { getRandomBytesAsync } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

// Nova's database is encrypted with SQLCipher (expo-sqlite's useSQLCipher in app.json).
// The key is random, made on the phone, and kept only in the secure store.

const PLAIN_DB = 'nova.db';
const SECURE_DB = 'nova-secure.db';
const KEY_NAME = 'nova_db_key';
const ENCRYPTED = process.env.EXPO_OS !== 'web';

/** Web has no SQLCipher, so the web preview keeps a plain database. */
export const DATABASE_NAME = ENCRYPTED ? SECURE_DB : PLAIN_DB;

/** The database key as 64 hex digits, made the first time it's needed. */
export async function databaseKey() {
  const saved = await SecureStore.getItemAsync(KEY_NAME);
  if (saved) return saved;
  const key = Array.from(await getRandomBytesAsync(32), (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

const NO_CIPHER = "This build of Nova can't encrypt its database, so it won't open it. Install a build made with encryption turned on.";

/** Opens the encrypted database: the key must come before anything else reads it. */
export async function unlockDatabase(db: SQLiteDatabase) {
  if (!ENCRYPTED) return;
  await db.execAsync(`PRAGMA key = "x'${await databaseKey()}'"`);
  // Without SQLCipher in the build, PRAGMA key silently does nothing and data would be saved unencrypted.
  if (!(await db.getFirstAsync('PRAGMA cipher_version'))) throw new Error(NO_CIPHER);
  try {
    await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
  } catch {
    throw new Error("Nova's database can't be opened with this phone's key. Your data is still there; reinstalling or clearing Nova's storage starts again empty.");
  }
}

/**
 * Once, after updating from a version without encryption: copies the old
 * plain database into the encrypted one, then deletes it. The encrypted file
 * is only opened after the plain one is gone, so a copy cut short is simply
 * made again.
 */
export async function encryptOldDatabase() {
  if (!ENCRYPTED || !new File(`file://${defaultDatabaseDirectory}/${PLAIN_DB}`).exists) return;
  const plain = await openDatabaseAsync(PLAIN_DB);
  try {
    if (!(await plain.getFirstAsync('PRAGMA cipher_version'))) throw new Error(NO_CIPHER);
    const version = (await plain.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    await deleteDatabaseAsync(SECURE_DB).catch(() => {});
    const path = `${defaultDatabaseDirectory}/${SECURE_DB}`.replace(/'/g, "''");
    await plain.execAsync(`ATTACH DATABASE '${path}' AS secure KEY "x'${await databaseKey()}'"`);
    await plain.execAsync("SELECT sqlcipher_export('secure')");
    // sqlcipher_export copies tables, not the schema version migrate() relies on.
    await plain.execAsync(`PRAGMA secure.user_version = ${Number(version)}`);
    await plain.execAsync('DETACH DATABASE secure');
  } finally {
    await plain.closeAsync();
  }
  await deleteDatabaseAsync(PLAIN_DB);
}
