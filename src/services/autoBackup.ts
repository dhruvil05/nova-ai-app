import { Directory, File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getSetting, setSetting } from '@/db/settingsRepo';
import { getBackupPassword, setBackupPassword } from '@/lib/secrets';

import { BACKUPS_SUPPORTED, createBackup, deleteBackupCopy } from './backup';

// Automatic backups: the same password-protected file as a manual backup,
// written to a folder the user chose. Nova's data only changes while it's
// used, so a check whenever it's opened is enough; nothing runs in the background.

export type BackupEvery = 'daily' | 'weekly';

export interface AutoBackup {
  /** The chosen folder, as Android's content:// address. */
  folder: string;
  every: BackupEvery;
  /** When the last backup was written, in Unix milliseconds. */
  last?: number;
  /** Why the last try failed; cleared by the next success. */
  error?: string;
}

/** Older automatic backups beyond this many are deleted. */
export const KEEP = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const OURS = /^nova-auto-\d{4}-\d{2}-\d{2}\.db$/;

const dayOf = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function isDue({ every, last }: Pick<AutoBackup, 'every' | 'last'>, now = new Date()) {
  if (!last || last > now.getTime()) return true;
  return every === 'daily' ? dayOf(new Date(last)) !== dayOf(now) : now.getTime() - last >= 7 * DAY_MS;
}

/** The automatic backups in a folder listing that are past the newest KEEP. Never names Nova didn't write. */
export function outdated(names: string[]) {
  return names.filter((name) => OURS.test(name)).sort().reverse().slice(KEEP);
}

async function save(db: SQLiteDatabase, config: AutoBackup | null) {
  await setSetting(db, 'auto_backup', config && JSON.stringify(config));
}

/** The settings, or null while automatic backups are off (or this phone doesn't have their password). */
export async function loadAutoBackup(db: SQLiteDatabase): Promise<AutoBackup | null> {
  if (!BACKUPS_SUPPORTED) return null;
  const saved = await getSetting(db, 'auto_backup');
  if (!saved || !(await getBackupPassword())) return null;
  try {
    return JSON.parse(saved) as AutoBackup;
  } catch {
    return null;
  }
}

/** Lets the user choose a folder; null if they cancel. Android remembers the permission. */
export async function pickBackupFolder(): Promise<string | null> {
  try {
    return (await Directory.pickDirectoryAsync()).uri;
  } catch (error) {
    if (/cancel/i.test(error instanceof Error ? error.message : String(error))) return null;
    throw error;
  }
}

/** The folder's name for people: "Nova backups" from content://…/tree/primary%3ANova%20backups. */
export function folderName(uri: string) {
  try {
    return decodeURIComponent(uri).split(/[/:]/).filter(Boolean).at(-1) ?? 'Chosen folder';
  } catch {
    return 'Chosen folder';
  }
}

async function writeTo(folderUri: string, db: SQLiteDatabase, password: string, now: Date) {
  const folder = new Directory(folderUri);
  if (!folder.exists) throw new Error('Nova can’t open the backup folder any more. Choose it again.');
  const name = `nova-auto-${dayOf(now)}.db`;
  const uri = await createBackup(db, password, now, name);
  try {
    const made = new File(uri);
    await made.copy(folder, { overwrite: true });
    const files = folder.list().filter((entry) => entry instanceof File);
    // Older backups are only deleted once the new one is there in full.
    const copy = files.find((file) => file.name === name);
    if (!copy || copy.size !== made.size) throw new Error('The backup didn’t copy completely. Is the phone’s storage full?');
    const old = new Set(outdated(files.map((file) => file.name)));
    for (const file of files) if (old.has(file.name)) file.delete();
  } finally {
    deleteBackupCopy(uri);
  }
}

let running: Promise<AutoBackup | null> | null = null;

/**
 * Backs up if one is due, or right away with `force`. Problems are kept in
 * the settings and shown on the backup screen; the next opening tries again.
 */
export function runAutoBackup(db: SQLiteDatabase, { force = false, now = new Date() } = {}): Promise<AutoBackup | null> {
  running ??= (async () => {
    const config = await loadAutoBackup(db);
    if (!config || (!force && !isDue(config, now))) return config;
    let result: Partial<AutoBackup>;
    try {
      await writeTo(config.folder, db, await getBackupPassword(), now);
      result = { last: now.getTime(), error: undefined };
    } catch (error) {
      result = { error: error instanceof Error ? error.message : String(error) };
    }
    // Read again: the user may have changed or turned off backups meanwhile.
    const current = await loadAutoBackup(db);
    if (!current) return null;
    const next = { ...current, ...result };
    await save(db, next);
    return next;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Turns automatic backups on and makes the first one. */
export async function turnOnAutoBackup(db: SQLiteDatabase, folder: string, every: BackupEvery, password: string) {
  await setBackupPassword(password);
  await save(db, { folder, every });
  return runAutoBackup(db, { force: true });
}

export async function changeAutoBackup(db: SQLiteDatabase, changes: Partial<Pick<AutoBackup, 'folder' | 'every'>>) {
  const config = await loadAutoBackup(db);
  if (!config) return null;
  const next = { ...config, ...changes };
  await save(db, next);
  return next;
}

/** Stops automatic backups; the ones already made stay in the folder. */
export async function turnOffAutoBackup(db: SQLiteDatabase) {
  await save(db, null);
  await setBackupPassword('');
}
