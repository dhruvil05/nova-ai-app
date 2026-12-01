import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { systemPrompt } from '@/ai/prompt';
import { speakable, speechChunks } from '@/lib/speakable';
import { isStopCommand } from '@/lib/voiceCommands';

// The voice conversation loop (spec §9.1) with stand-ins for listening,
// speaking, the music player and the chat, so each step can be scripted.

/** What the user "says" next; null means they stay quiet. */
let mockUtterances: (string | null)[] = [];
let mockListens = 0;
const mockSpoken: string[] = [];
const mockDucked: boolean[] = [];
const mockSent: { text: string; voice?: boolean }[] = [];
/** Lets a test hold a spoken reply open, to end the conversation mid-sentence. */
let mockHoldSpeech: ((outcome: 'done' | 'stopped') => void) | null = null;
let mockHold = false;
let mockChatError: string | null = null;
let mockDictationError: string | null = null;

jest.mock('@/services/dictation', () => ({
  startDictation: async (options: { onText: (t: string) => void; onEnd: (e?: string) => void; continuous?: boolean; language?: string }) => {
    mockListens++;
    const said = mockUtterances.shift() ?? null;
    let ended = false;
    const end = (error?: string) => {
      if (!ended) {
        ended = true;
        options.onEnd(error);
      }
    };
    if (mockDictationError) setTimeout(() => end(mockDictationError!), 0);
    else if (said !== null) {
      setTimeout(() => {
        options.onText(said);
        end();
      }, 0);
    }
    return { stop: () => end(), abort: () => end() };
  },
}));

jest.mock('@/services/speech', () => ({
  speak: (text: string) => {
    mockSpoken.push(text);
    if (!mockHold) return Promise.resolve('done');
    return new Promise<'done' | 'stopped'>((resolve) => {
      mockHoldSpeech = resolve;
    });
  },
  stopSpeaking: async () => mockHoldSpeech?.('stopped'),
}));

jest.mock('@/services/player', () => ({ duckMusic: (on: boolean) => mockDucked.push(on) }));

jest.mock('@/store/chatStore', () => {
  const state = {
    messages: [] as { role: string; text: string }[],
    error: null as string | null,
    send: async (_db: unknown, text: string, _images: unknown, options?: { voice?: boolean }) => {
      mockSent.push({ text, voice: options?.voice });
      state.messages.push({ role: 'user', text });
      if (mockChatError) state.error = mockChatError;
      else state.messages.push({ role: 'assistant', text: `**Answer** to ${text}` });
    },
    stop: () => {},
  };
  return { useChatStore: { getState: () => state } };
});

type VoiceModule = typeof import('@/store/voiceStore');
let voice: VoiceModule['useVoiceStore'];
const db = {} as SQLiteDatabase;

/** Waits until the conversation has ended (or fails the test). */
async function finished() {
  for (let i = 0; i < 200 && voice.getState().active; i++) await new Promise((r) => setTimeout(r, 1));
  expect(voice.getState().active).toBe(false);
}

beforeEach(() => {
  mockUtterances = [];
  mockListens = 0;
  mockSpoken.length = 0;
  mockDucked.length = 0;
  mockSent.length = 0;
  mockHold = false;
  mockHoldSpeech = null;
  mockChatError = null;
  mockDictationError = null;
  jest.isolateModules(() => {
    voice = (require('@/store/voiceStore') as VoiceModule).useVoiceStore;
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('a voice conversation', () => {
  test('hands-free: listens, sends, speaks each reply, until the user says stop', async () => {
    mockUtterances = ['what time is it', 'play some music', 'stop'];
    voice.getState().start(db);
    await finished();
    expect(mockSent).toEqual([
      { text: 'what time is it', voice: true },
      { text: 'play some music', voice: true },
    ]);
    expect(mockSpoken).toEqual(['**Answer** to what time is it', '**Answer** to play some music']);
    expect(mockListens).toBe(3);
    // Music is lowered for the whole conversation and restored once at the end.
    expect(mockDucked).toEqual([true, false]);
  });

  test('one question: with hands-free off, it stops after the first reply', async () => {
    mockUtterances = ['what is on my calendar', 'this should not be heard'];
    voice.getState().setHandsFree(false);
    voice.getState().start(db);
    await finished();
    expect(mockSent.map((m) => m.text)).toEqual(['what is on my calendar']);
    expect(mockListens).toBe(1);
  });

  test('8 seconds of silence ends the conversation without sending anything', async () => {
    jest.useFakeTimers();
    mockUtterances = [null];
    voice.getState().start(db);
    await jest.advanceTimersByTimeAsync(7_999);
    expect(voice.getState().active).toBe(true);
    await jest.advanceTimersByTimeAsync(2);
    expect(voice.getState().active).toBe(false);
    expect(mockSent).toEqual([]);
    expect(mockDucked).toEqual([true, false]);
  });

  test('ending during a spoken reply stops it, and nothing more is heard', async () => {
    mockUtterances = ['tell me a long story', 'more'];
    mockHold = true;
    voice.getState().start(db);
    for (let i = 0; i < 100 && voice.getState().phase !== 'speaking'; i++) await new Promise((r) => setTimeout(r, 1));
    expect(voice.getState().phase).toBe('speaking');
    voice.getState().end();
    expect(voice.getState()).toMatchObject({ active: false, phase: null });
    await new Promise((r) => setTimeout(r, 5));
    expect(mockListens).toBe(1);
    expect(mockDucked).toEqual([true, false]);
  });

  test('skip stops the reply and, hands-free, listens again', async () => {
    mockUtterances = ['tell me a long story', 'stop'];
    mockHold = true;
    voice.getState().start(db);
    for (let i = 0; i < 100 && voice.getState().phase !== 'speaking'; i++) await new Promise((r) => setTimeout(r, 1));
    voice.getState().skip();
    await finished();
    expect(mockListens).toBe(2);
  });

  test('a listening problem, like a refused microphone, is shown and ends the conversation', async () => {
    mockDictationError = 'Nova needs the microphone for voice typing.';
    voice.getState().start(db);
    await finished();
    expect(voice.getState().error).toBe('Nova needs the microphone for voice typing.');
    expect(mockSent).toEqual([]);
  });

  test('when the AI request fails, nothing is read aloud', async () => {
    mockUtterances = ['hello'];
    mockChatError = 'Request failed (401).';
    voice.getState().start(db);
    await finished();
    expect(mockSpoken).toEqual([]);
  });
});

describe('read aloud', () => {
  const tick = () => new Promise((r) => setTimeout(r, 1));

  test('reads a reply with the music lowered, then brings it back', async () => {
    await voice.getState().readAloud(7, 'Your bill is due on the 15th.');
    expect(mockSpoken).toEqual(['Your bill is due on the 15th.']);
    expect(mockDucked).toEqual([true, false]);
    expect(voice.getState().readingId).toBeNull();
  });

  test('tapping again stops it; tapping another reply switches to that one', async () => {
    mockHold = true;
    void voice.getState().readAloud(1, 'First reply.');
    await tick();
    expect(voice.getState().readingId).toBe(1);

    void voice.getState().readAloud(2, 'Second reply.');
    await tick();
    expect(voice.getState().readingId).toBe(2);
    expect(mockSpoken).toEqual(['First reply.', 'Second reply.']);

    await voice.getState().readAloud(2, 'Second reply.');
    expect(voice.getState().readingId).toBeNull();
    expect(mockDucked[mockDucked.length - 1]).toBe(false);
  });

  test('does nothing during a voice conversation, which speaks replies itself', async () => {
    mockUtterances = [null];
    jest.useFakeTimers();
    voice.getState().start(db);
    await voice.getState().readAloud(3, 'Should not be read.');
    expect(mockSpoken).toEqual([]);
    voice.getState().end();
  });

  test('starting a conversation stops a reply being read', async () => {
    mockHold = true;
    void voice.getState().readAloud(4, 'A long reply.');
    await tick();
    mockUtterances = ['stop'];
    voice.getState().start(db);
    expect(voice.getState().readingId).toBeNull();
    await finished();
  });
});

describe('stop words', () => {
  test('whole utterances in English, Hindi and Gujarati end the conversation', () => {
    for (const phrase of ['Stop', 'stop.', "That's all", 'bas', 'Band karo', 'बस', 'रुको', 'બસ', 'બંધ કરો']) {
      expect(isStopCommand(phrase)).toBe(true);
    }
  });

  test('a request that only contains the word is sent to the AI', () => {
    expect(isStopCommand('stop the music')).toBe(false);
    expect(isStopCommand('bas stop pe utaar do')).toBe(false);
  });
});

describe('reading replies aloud', () => {
  test('Markdown is read as words: emphasis, links, headings and lists', () => {
    expect(speakable('## Plan\n- **Morning**: City Palace\n- Lunch at [Ambrai](https://ambrai.in)\n\nSee https://example.com')).toBe(
      'Plan. Morning: City Palace. Lunch at Ambrai. See a link.'
    );
  });

  test('code and tables are mentioned, not read out', () => {
    expect(speakable('Try this:\n```js\nconst x = 1;\n```\n| a | b |\n|---|---|\n| 1 | 2 |\nDone!')).toBe(
      'Try this: (There is some code on screen.) (There is a table on screen.) Done!'
    );
  });

  test('long text is split at sentence ends, losing nothing', () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const chunks = speechChunks(text, 200);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.every((c) => c.endsWith('.'))).toBe(true);
    expect(chunks.join(' ')).toBe(text);
  });

  test('voice mode asks the model for short, plain spoken replies', () => {
    expect(systemPrompt({ voice: true })).toMatch(/hear your reply read aloud. Keep it to 1-3 short sentences/);
    expect(systemPrompt()).not.toMatch(/read aloud/);
  });
});
