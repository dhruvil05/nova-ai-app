import { File } from 'expo-file-system';

import { getPicovoiceKey } from '@/lib/secrets';

import { NovaWakeWord } from '../../modules/wake-word';

/**
 * Voice ID: checks whether a recorded request sounds like the owner, with
 * Picovoice Eagle on the phone. Recordings hold the user's voice, so each
 * one is deleted as soon as it has been checked, or straight away if it
 * isn't needed.
 */

/** Deletes a request recording. Never throws. */
export function discardRecording(uri: string | undefined) {
  if (!uri) return;
  try {
    const file = new File(uri.startsWith('file:') ? uri : `file://${uri}`);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or in the cache folder Android clears anyway.
  }
}

/**
 * How much the recording sounds like the owner, 0 to 1, or null if there
 * wasn't enough speech to tell. Deletes the recording either way. Throws
 * with a message to show if Voice ID can't run (no AccessKey, Picovoice
 * refused it, not set up).
 */
export async function scoreRecording(uri: string): Promise<number | null> {
  try {
    const wake = NovaWakeWord;
    if (!wake) throw new Error('Voice ID needs a newer build of Nova.');
    const accessKey = await getPicovoiceKey();
    if (!accessKey) throw new Error('Add your Picovoice AccessKey first.');
    return await wake.verifySpeaker(accessKey, uri);
  } finally {
    discardRecording(uri);
  }
}
