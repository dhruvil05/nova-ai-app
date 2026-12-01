import { requireOptionalNativeModule } from 'expo';

import { speakable, speechChunks } from '@/lib/speakable';

/**
 * Text to speech with the phone's own voices (expo-speech, spec §9.1).
 * Replies are cleaned of Markdown first, and long ones are spoken in pieces.
 */

export interface SpeechSettings {
  /** BCP 47 language, such as en-IN or hi-IN. */
  language: string;
  /** 1 is normal speed. */
  rate?: number;
  /** A voice identifier from getAvailableVoicesAsync, or undefined for the language's default. */
  voice?: string;
}

function available() {
  return process.env.EXPO_OS === 'web' || !!requireOptionalNativeModule('ExpoSpeech');
}

/** Each call gets a number, so a stop() also settles a speak() still waiting between pieces. */
let current = 0;

/**
 * Reads a reply aloud and resolves when it has finished ('done') or was
 * stopped ('stopped'). Throws if speech isn't available in this build.
 */
export async function speak(markdown: string, { language, rate = 1, voice }: SpeechSettings): Promise<'done' | 'stopped'> {
  if (!available()) throw new Error('Spoken replies need a newer build of Nova than the one installed on this phone.');
  const Speech = await import('expo-speech');
  const id = ++current;
  const pieces = speechChunks(speakable(markdown), Math.min(3900, Speech.maxSpeechInputLength || 3900));
  for (const piece of pieces) {
    const outcome = await new Promise<'done' | 'stopped'>((resolve, reject) => {
      Speech.speak(piece, {
        language,
        rate,
        voice,
        onDone: () => resolve('done'),
        onStopped: () => resolve('stopped'),
        onError: (error) => reject(error instanceof Error ? error : new Error(String(error))),
      });
    });
    if (outcome === 'stopped' || id !== current) return 'stopped';
  }
  return 'done';
}

/** Stops speaking straight away. */
export async function stopSpeaking() {
  current++;
  if (!available()) return;
  const Speech = await import('expo-speech');
  await Speech.stop();
}

export interface VoiceOption {
  id: string;
  name: string;
  language: string;
  enhanced: boolean;
}

/** The phone's voices for a language, such as every en-IN voice. */
export async function voicesFor(language: string): Promise<VoiceOption[]> {
  if (!available()) return [];
  const Speech = await import('expo-speech');
  const prefix = language.toLowerCase();
  return (await Speech.getAvailableVoicesAsync())
    .filter((v) => v.language.toLowerCase().replace('_', '-').startsWith(prefix))
    .map((v) => ({ id: v.identifier, name: v.name, language: v.language, enhanced: v.quality === Speech.VoiceQuality.Enhanced }));
}
