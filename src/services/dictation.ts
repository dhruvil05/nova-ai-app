import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionErrorEvent } from 'expo-speech-recognition';

import { holdWakeWord, releaseWakeWord } from './wakeMic';

/**
 * Voice typing: speech to text through the phone's speech service (Google's
 * on Android). The words go into the message box to check before sending.
 */

export interface Dictation {
  /** Stops listening and keeps what was heard. */
  stop: () => void;
  /** Stops listening and drops anything not yet final. */
  abort: () => void;
}

interface Handlers {
  /** Everything heard so far in this session, final and in-progress words together. */
  onText: (text: string) => void;
  /**
   * Listening has ended, with a message if it ended because of a problem,
   * and the recording if `record` was set and the phone could make one.
   */
  onEnd: (error?: string, audioUri?: string) => void;
  /** BCP 47 language such as en-IN, hi-IN or gu-IN. Defaults to the phone's language. */
  language?: string;
  /**
   * Keep listening through pauses until stop() (typing by voice), or stop
   * after one sentence (a spoken question). Default true.
   */
  continuous?: boolean;
  /**
   * Also save what was heard as a 16 kHz WAV file (Android 13 and later),
   * for voice ID. The caller deletes it.
   */
  record?: boolean;
}

/** The phone's language, such as en-IN or hi-IN, so recognition matches how the user speaks. */
function deviceLanguage() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch {
    return 'en-US';
  }
}

const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(' ');

function describe(event: ExpoSpeechRecognitionErrorEvent, lang: string): string | undefined {
  switch (event.error) {
    // Stopped on purpose, or nothing was said: not worth a message.
    case 'aborted':
    case 'no-speech':
    case 'speech-timeout':
      return undefined;
    case 'not-allowed':
      return 'Nova needs the microphone for voice typing. Allow it in the phone’s Settings.';
    case 'service-not-allowed':
      return 'Speech recognition isn’t available on this phone. Check that Google’s speech services are installed and enabled.';
    case 'language-not-supported':
      return `Voice typing doesn’t support ${lang} on this phone.`;
    case 'network':
      return 'Voice typing needs an internet connection on this phone.';
    case 'audio-capture':
      return 'Couldn’t use the microphone. Another app may be using it.';
    case 'busy':
    case 'too-many-requests':
      return 'The speech service is busy. Try again in a moment.';
    default:
      return event.message || `Voice typing stopped (${event.error}).`;
  }
}

/** Whether this phone can save what it hears to a file while recognising it (Android 13 and later). */
export async function canRecordSpeech(): Promise<boolean> {
  if (process.env.EXPO_OS === 'web' || !requireOptionalNativeModule('ExpoSpeechRecognition')) return false;
  const { ExpoSpeechRecognitionModule: speech } = await import('expo-speech-recognition');
  try {
    return speech.supportsRecording();
  } catch {
    return false;
  }
}

/** Starts listening. Throws with a message to show if voice typing can't start. */
export async function startDictation({ onText, onEnd, language, continuous = true, record = false }: Handlers): Promise<Dictation> {
  // The web build uses the browser's own speech API; the phone needs the native module in its build.
  if (process.env.EXPO_OS !== 'web' && !requireOptionalNativeModule('ExpoSpeechRecognition')) {
    throw new Error('Voice typing needs a newer build of Nova than the one installed on this phone.');
  }
  const { ExpoSpeechRecognitionModule: speech } = await import('expo-speech-recognition');

  const permission = await speech.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Nova needs the microphone for voice typing. Allow it in the phone’s Settings.');
  }
  if (!speech.isRecognitionAvailable()) {
    throw new Error('Speech recognition isn’t available here. On Android, check that Google’s speech services are installed and enabled.');
  }

  const lang = language || deviceLanguage();
  // In continuous mode Android sends each pause as its own final segment, so finished segments are kept here.
  let finished = '';
  let error: string | undefined;
  let audioUri: string | undefined;
  const recording = record && process.env.EXPO_OS !== 'web' && speech.supportsRecording();
  const subscriptions = [
    speech.addListener('result', (event) => {
      const heard = event.results[0]?.transcript ?? '';
      if (event.isFinal) finished = join(finished, heard);
      onText(event.isFinal ? finished : join(finished, heard));
    }),
    speech.addListener('error', (event) => {
      error ??= describe(event, lang);
    }),
    speech.addListener('audioend', (event) => {
      if (event.uri) audioUri = event.uri;
    }),
    speech.addListener('end', () => {
      for (const subscription of subscriptions) subscription.remove();
      releaseWakeWord('dictation');
      onEnd(error, audioUri);
    }),
  ];

  // The wake word lets go of the microphone while Nova listens.
  holdWakeWord('dictation');
  try {
    speech.start({
      lang,
      interimResults: true,
      continuous,
      maxAlternatives: 1,
      addsPunctuation: true,
      ...(recording && { recordingOptions: { persist: true } }),
    });
  } catch (startError) {
    for (const subscription of subscriptions) subscription.remove();
    releaseWakeWord('dictation');
    throw startError;
  }
  return { stop: () => speech.stop(), abort: () => speech.abort() };
}
