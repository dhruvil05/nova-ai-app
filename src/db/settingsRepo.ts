import type { SQLiteDatabase } from 'expo-sqlite';

export type SettingKey =
  | 'active_provider_id'
  /** JSON list of { providerId, model }, most recent first. */
  | 'recent_models'
  /** Custom instructions: what the user wants Nova to know about them, and how to reply. */
  | 'about_user'
  | 'reply_style'
  /** Set once Nova has looked for songs on the phone, so it asks for permission only once by itself. */
  | 'music_scanned'
  /** Voice conversations: the language Nova listens and speaks in (en-IN, hi-IN or gu-IN). */
  | 'voice_language'
  /** Spoken reply speed, 1 = normal. */
  | 'voice_rate'
  /** The phone's text-to-speech voice for spoken replies; unset for the language's default. */
  | 'voice_id'
  /** '1' while the user wants Nova to listen for its wake word; the AccessKey itself is in the secure store. */
  | 'wake_word_enabled'
  /** A custom wake word: the path of its .ppn file in Nova's folder, and the phrase it was trained for. */
  | 'wake_word_custom_path'
  | 'wake_word_custom_phrase'
  /** How easily the wake word triggers, 0 to 1. */
  | 'wake_word_sensitivity'
  /** Voice ID: how closely a voice must match the owner's to be trusted while the phone is locked, 0 to 1. */
  | 'voice_id_threshold'
  /** JSON AiPrivacy (src/ai/privacy.ts): areas kept from the AI, hidden numbers, asking first, private mode. */
  | 'ai_privacy'
  /** '1' to answer with the model on the phone when the online provider can't be reached. */
  | 'offline_fallback'
  /** JSON list of reminders, written just before a backup: they otherwise live only in Android's schedule. */
  | 'reminders_backup'
  /** JSON AutoBackup (src/services/autoBackup.ts); its password is in the secure store. */
  | 'auto_backup';

export async function getSetting(db: SQLiteDatabase, key: SettingKey): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: SettingKey, value: string | null) {
  if (value === null) {
    await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  } else {
    await db.runAsync(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value
    );
  }
}
