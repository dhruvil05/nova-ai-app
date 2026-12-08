import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

// Voice ID while the phone is locked: each spoken request is recorded and
// checked against the owner's voice before it's sent. A match trusts the
// speaker for a short while; reading is then allowed, changes still need
// the phone unlocked. Listening, speaking, the player, the chat and the
// Eagle check are stand-ins here; the Kotlin side is checked on the phone.

/** What the user "says" next, and the recording each request leaves. */
let mockUtterances: string[] = [];
let mockRecordAsked: boolean[] = [];
const mockDiscarded: string[] = [];
const mockScored: string[] = [];
/** The scores Eagle gives the next recordings, in order (then 0.9); an Error makes that check fail. */
let mockScores: (number | null | Error)[] = [];
/** Whether each request was sent with the voice trusted, as the chat would see it. */
const mockSentTrusted: boolean[] = [];

jest.mock('@/services/dictation', () => ({
  canRecordSpeech: async () => true,
  startDictation: async (options: { onText: (t: string) => void; onEnd: (e?: string, uri?: string) => void; record?: boolean }) => {
    mockRecordAsked.push(!!options.record);
    const said = mockUtterances.shift();
    const uri = `file:///cache/recording_${mockRecordAsked.length}.wav`;
    if (said !== undefined) {
      setTimeout(() => {
        options.onText(said);
        // Like Android, a recording exists only when asked for.
        options.onEnd(undefined, options.record ? uri : undefined);
      }, 0);
    }
    return { stop: () => {}, abort: () => {} };
  },
}));

jest.mock('@/services/voiceId', () => ({
  discardRecording: (uri?: string) => uri && mockDiscarded.push(uri),
  scoreRecording: async (uri: string) => {
    mockScored.push(uri);
    mockDiscarded.push(uri);
    const score = mockScores.length ? mockScores.shift()! : 0.9;
    if (score instanceof Error) throw score;
    return score;
  },
}));

jest.mock('@/services/speech', () => ({ speak: async () => 'done', stopSpeaking: async () => {} }));
jest.mock('@/services/player', () => ({ duckMusic: () => {} }));

jest.mock('@/store/chatStore', () => {
  const state = {
    messages: [] as { role: string; text: string }[],
    error: null as string | null,
    send: async (_db: unknown, text: string) => {
      mockSentTrusted.push(mockLock!.getState().voiceTrusted());
      state.messages.push({ role: 'user', text }, { role: 'assistant', text: `Answer to ${text}` });
    },
    stop: () => {},
  };
  return { useChatStore: { getState: () => state } };
});

type Lock = typeof import('@/store/lockStore');
/** The real lock store the voice code uses, so the chat stand-in can see the trust. */
let mockLock: Lock['useLockStore'] | null = null;
let lock: Lock['useLockStore'];
let VOICE_TRUST_MS: number;
let voice: (typeof import('@/store/voiceStore'))['useVoiceStore'];
let voiceId: (typeof import('@/store/voiceIdStore'))['useVoiceIdStore'];
const db = {} as SQLiteDatabase;

async function finished() {
  for (let i = 0; i < 200 && voice.getState().active; i++) await new Promise((r) => setTimeout(r, 1));
  expect(voice.getState().active).toBe(false);
}

beforeEach(() => {
  mockUtterances = [];
  mockRecordAsked = [];
  mockDiscarded.length = 0;
  mockScored.length = 0;
  mockSentTrusted.length = 0;
  mockScores = [];
  jest.isolateModules(() => {
    ({ useLockStore: lock, VOICE_TRUST_MS } = require('@/store/lockStore') as Lock);
    voice = (require('@/store/voiceStore') as typeof import('@/store/voiceStore')).useVoiceStore;
    voiceId = (require('@/store/voiceIdStore') as typeof import('@/store/voiceIdStore')).useVoiceIdStore;
  });
  mockLock = lock;
  lock.setState({ locked: true, trustedUntil: 0 });
  voiceId.setState({ available: true, hasProfile: true, threshold: 0.65, error: null });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('trusting a voice', () => {
  test('a match trusts the speaker for a while, then trust runs out', () => {
    jest.useFakeTimers();
    expect(lock.getState().restricted()).toBe(true);
    lock.getState().trustVoice(true);
    expect(lock.getState().voiceTrusted()).toBe(true);
    expect(lock.getState().restricted()).toBe(false);
    jest.advanceTimersByTime(VOICE_TRUST_MS + 1);
    expect(lock.getState().voiceTrusted()).toBe(false);
    expect(lock.getState().restricted()).toBe(true);
  });

  test('a different voice ends the trust at once; too little speech leaves it', () => {
    lock.getState().trustVoice(true);
    lock.getState().trustVoice(null);
    expect(lock.getState().voiceTrusted()).toBe(true);
    lock.getState().trustVoice(false);
    expect(lock.getState().voiceTrusted()).toBe(false);
  });

  test('unlocked phones need no trust, and locking again starts without it', () => {
    lock.setState({ locked: false });
    lock.getState().trustVoice(true);
    expect(lock.getState().trustedUntil).toBe(0);
    lock.setState({ locked: true });
    expect(lock.getState().voiceTrusted()).toBe(false);
  });
});

describe('checking each spoken request while locked', () => {
  test('the owner’s voice is recognised before the request is sent, and the recording is deleted', async () => {
    mockUtterances = ['read my shopping note', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockRecordAsked[0]).toBe(true);
    expect(mockScored).toEqual(['file:///cache/recording_1.wav']);
    expect(mockSentTrusted).toEqual([true]);
    // Both recordings are gone: the checked one and the "stop".
    expect(mockDiscarded).toEqual(expect.arrayContaining(['file:///cache/recording_1.wav', 'file:///cache/recording_2.wav']));
  });

  test('a voice below the strictness isn’t trusted', async () => {
    mockScores = [0.6];
    mockUtterances = ['read my shopping note', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockSentTrusted).toEqual([false]);
  });

  test('stricter settings need a closer match', async () => {
    voiceId.setState({ threshold: 0.8 });
    mockScores = [0.75];
    mockUtterances = ['read my shopping note', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockSentTrusted).toEqual([false]);
  });

  test('when the check fails, the voice isn’t trusted and the problem is shown in Settings', async () => {
    mockScores = [new Error('Picovoice refused this AccessKey for Voice ID.')];
    lock.getState().trustVoice(true);
    mockUtterances = ['read my shopping note', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockSentTrusted).toEqual([false]);
    expect(voiceId.getState().error).toMatch(/refused/);
  });

  test('another person speaking after the owner loses the trust', async () => {
    mockUtterances = ['play some music', 'read my bank note', 'stop'];
    // First request: the owner. Second: someone else.
    mockScores = [0.9, 0.2];
    voice.getState().start(db);
    await finished();
    expect(mockSentTrusted).toEqual([true, false]);
  });

  test('without Voice ID set up, or with the phone unlocked, nothing is recorded', async () => {
    voiceId.setState({ hasProfile: false });
    mockUtterances = ['play some music', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockRecordAsked.every((r) => !r)).toBe(true);
    expect(mockScored).toEqual([]);

    voiceId.setState({ hasProfile: true });
    lock.setState({ locked: false });
    mockRecordAsked = [];
    mockUtterances = ['play some music', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockRecordAsked.every((r) => !r)).toBe(true);
  });
});
