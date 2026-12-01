import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

// Lock-screen voice glue (spec §9.2) with a fake native wake-word module, a
// fake voice store, and stand-ins for permissions, settings and secrets.

type Listener = (payload?: unknown) => void;
const mockNative = {
  calls: [] as string[],
  listeners: {} as Record<string, Listener>,
  state: { running: false, paused: false, enabled: false },
  pendingWake: false,
  reset() {
    this.calls = [];
    this.listeners = {};
    this.state = { running: false, paused: false, enabled: false };
    this.pendingWake = false;
  },
};

jest.mock('../modules/wake-word', () => ({
  NovaWakeWord: {
    getState: () => mockNative.state,
    start: (options: { keyword?: string; keywordPath?: string; sensitivity?: number }) =>
      mockNative.calls.push(`start:${options.keywordPath ?? options.keyword}:${options.sensitivity}`),
    stop: () => mockNative.calls.push('stop'),
    pause: () => mockNative.calls.push('pause'),
    resume: () => mockNative.calls.push('resume'),
    takePendingWake: () => {
      const pending = mockNative.pendingWake;
      mockNative.pendingWake = false;
      return pending;
    },
    showOverLockScreen: (show: boolean) => mockNative.calls.push(`overLock:${show}`),
    clearWakeNotification: () => mockNative.calls.push('clearNotification'),
    isIgnoringBatteryOptimizations: () => true,
    openBatterySettings: () => {},
    openAppSettings: () => {},
    addListener: (event: string, listener: Listener) => {
      mockNative.listeners[event] = listener;
      return { remove: () => delete mockNative.listeners[event] };
    },
  },
}));

let mockAppStateListener: ((state: string) => void) | null = null;
let mockMicGranted = true;
jest.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (state: string) => void) => {
      mockAppStateListener = listener;
      return { remove: () => (mockAppStateListener = null) };
    },
  },
  Platform: { Version: 34 },
  PermissionsAndroid: {
    PERMISSIONS: { RECORD_AUDIO: 'mic', POST_NOTIFICATIONS: 'notifications' },
    RESULTS: { GRANTED: 'granted' },
    check: async () => mockMicGranted,
    requestMultiple: async () => ({ mic: mockMicGranted ? 'granted' : 'denied' }),
  },
}));

const mockSettings = new Map<string, string>();
jest.mock('@/db/settingsRepo', () => ({
  getSetting: async (_db: unknown, key: string) => mockSettings.get(key) ?? null,
  setSetting: async (_db: unknown, key: string, value: string | null) => {
    if (value === null) mockSettings.delete(key);
    else mockSettings.set(key, value);
  },
}));

let mockKey = '';
jest.mock('@/lib/secrets', () => ({
  getPicovoiceKey: async () => mockKey,
  setPicovoiceKey: async (key: string) => {
    mockKey = key;
  },
}));

// A voice store whose conversations start and end when the test says.
jest.mock('@/store/voiceStore', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand');
  const store = create<{ active: boolean; canStart: boolean; start: () => void }>((set, get) => ({
    active: false,
    canStart: true,
    start: () => {
      if (get().canStart) set({ active: true });
    },
  }));
  return { useVoiceStore: store };
});

type WakeModule = typeof import('@/store/wakeWordStore');
type MicModule = typeof import('@/services/wakeMic');
type VoiceModule = { useVoiceStore: { getState: () => { active: boolean }; setState: (s: object) => void } };
let wake: WakeModule;
let mic: MicModule;
let voice: VoiceModule['useVoiceStore'];
const db = {} as SQLiteDatabase;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mockNative.reset();
  mockSettings.clear();
  mockKey = '';
  mockMicGranted = true;
  mockAppStateListener = null;
  jest.isolateModules(() => {
    wake = require('@/store/wakeWordStore');
    mic = require('@/services/wakeMic');
    voice = (require('@/store/voiceStore') as VoiceModule).useVoiceStore;
  });
});

describe('sharing the microphone', () => {
  test('the wake word pauses for the first use and resumes after the last', () => {
    mic.holdWakeWord('dictation');
    mic.holdWakeWord('conversation');
    expect(mockNative.calls).toEqual(['pause']);
    mic.releaseWakeWord('dictation');
    expect(mockNative.calls).toEqual(['pause']);
    mic.releaseWakeWord('conversation');
    expect(mockNative.calls).toEqual(['pause', 'resume']);
    // Releasing something never held changes nothing.
    mic.releaseWakeWord('dictation');
    expect(mockNative.calls).toEqual(['pause', 'resume']);
  });
});

describe('hearing the wake word', () => {
  test('starts a voice conversation over the lock screen, then listens for the word again', async () => {
    const stop = wake.initWakeWord(db);
    await flush();
    mockNative.calls = [];

    mockNative.listeners.onWake();
    expect(voice.getState().active).toBe(true);
    expect(mockNative.calls).toEqual(['overLock:true', 'pause']);

    voice.setState({ active: false });
    expect(mockNative.calls).toEqual(['overLock:true', 'pause', 'resume', 'clearNotification', 'overLock:false']);
    stop();
  });

  test('a wake during a conversation is ignored', async () => {
    const stop = wake.initWakeWord(db);
    await flush();
    voice.setState({ active: true });
    mockNative.calls = [];
    mockNative.listeners.onWake();
    expect(mockNative.calls).toEqual([]);
    stop();
  });

  test('if the conversation can’t start, listening comes back straight away', async () => {
    const stop = wake.initWakeWord(db);
    await flush();
    voice.setState({ canStart: false });
    mockNative.calls = [];
    mockNative.listeners.onWake();
    expect(mockNative.calls).toEqual(['overLock:true', 'clearNotification', 'overLock:false', 'resume']);
    stop();
  });

  test('a conversation started from the chat pauses the wake word but leaves the lock screen alone', async () => {
    const stop = wake.initWakeWord(db);
    await flush();
    mockNative.calls = [];
    voice.setState({ active: true });
    voice.setState({ active: false });
    expect(mockNative.calls).toEqual(['pause', 'resume']);
    stop();
  });

  test('opened by the "Nova heard you" notification, Nova starts talking', async () => {
    mockNative.pendingWake = true;
    const stop = wake.initWakeWord(db);
    expect(voice.getState().active).toBe(true);
    stop();
  });

  test('coming back to Nova after a wake it couldn’t take also starts talking', async () => {
    const stop = wake.initWakeWord(db);
    await flush();
    mockNative.pendingWake = true;
    mockAppStateListener?.('active');
    expect(voice.getState().active).toBe(true);
    stop();
  });
});

describe('turning it on and off', () => {
  test('when wanted, with a key and the microphone allowed, it starts listening as Nova opens', async () => {
    mockSettings.set('wake_word_enabled', '1');
    mockKey = 'test-access-key';
    const stop = wake.initWakeWord(db);
    await flush();
    await flush();
    expect(mockNative.calls).toContain('start:JARVIS:0.5');
    stop();
  });

  test('it doesn’t start without a key or without the microphone, and never asks by itself', async () => {
    mockSettings.set('wake_word_enabled', '1');
    let stop = wake.initWakeWord(db);
    await flush();
    await flush();
    expect(mockNative.calls).not.toContain('start:JARVIS:0.5');
    stop();

    mockKey = 'test-access-key';
    mockMicGranted = false;
    stop = wake.initWakeWord(db);
    await flush();
    await flush();
    expect(mockNative.calls).not.toContain('start:JARVIS:0.5');
    stop();
  });

  test('enable asks for permissions, remembers the choice and starts; disable stops', async () => {
    mockKey = 'test-access-key';
    await wake.useWakeWordStore.getState().enable(db);
    expect(mockSettings.get('wake_word_enabled')).toBe('1');
    expect(mockNative.calls).toEqual(['start:JARVIS:0.5']);

    await wake.useWakeWordStore.getState().disable(db);
    expect(mockSettings.has('wake_word_enabled')).toBe(false);
    expect(mockNative.calls).toEqual(['start:JARVIS:0.5', 'stop']);
  });

  test('a refused microphone is explained', async () => {
    mockKey = 'test-access-key';
    mockMicGranted = false;
    await wake.useWakeWordStore.getState().enable(db);
    expect(wake.useWakeWordStore.getState().error).toMatch(/needs the microphone/);
    expect(mockNative.calls).toEqual([]);
  });

  test('"Turn off" on the notification turns the setting off too', async () => {
    mockSettings.set('wake_word_enabled', '1');
    const stop = wake.initWakeWord(db);
    await flush();
    mockNative.listeners.onStateChange({ running: false, paused: false, enabled: false });
    await flush();
    expect(wake.useWakeWordStore.getState().enabled).toBe(false);
    expect(mockSettings.has('wake_word_enabled')).toBe(false);
    stop();
  });

  test('native errors, like a rejected AccessKey, are shown', async () => {
    const stop = wake.initWakeWord(db);
    mockNative.listeners.onError({ message: 'Picovoice refused this AccessKey.' });
    expect(wake.useWakeWordStore.getState().error).toBe('Picovoice refused this AccessKey.');
    stop();
  });
});

describe('custom wake word and sensitivity', () => {
  test('the start options use the custom file and its phrase, or Jarvis', () => {
    expect(wake.startOptions('k', { custom: null, sensitivity: 0.5 })).toEqual({ accessKey: 'k', keyword: 'JARVIS', label: 'Jarvis', sensitivity: 0.5 });
    expect(wake.startOptions('k', { custom: { path: 'file:///w/hey-nova.ppn', phrase: 'Hey Nova' }, sensitivity: 0.7 })).toEqual({
      accessKey: 'k',
      keywordPath: 'file:///w/hey-nova.ppn',
      label: 'Hey Nova',
      sensitivity: 0.7,
    });
  });

  test('choosing a custom word is remembered and, if listening, restarts with it', async () => {
    mockKey = 'test-access-key';
    await wake.useWakeWordStore.getState().enable(db);
    mockNative.calls = [];
    await wake.useWakeWordStore.getState().setCustom(db, { path: 'file:///w/hey-nova.ppn', phrase: 'Hey Nova' });
    expect(mockNative.calls).toEqual(['start:file:///w/hey-nova.ppn:0.5']);
    expect(mockSettings.get('wake_word_custom_phrase')).toBe('Hey Nova');
    expect(wake.useWakeWordStore.getState().phrase()).toBe('Hey Nova');

    await wake.useWakeWordStore.getState().setCustom(db, null);
    expect(mockSettings.has('wake_word_custom_path')).toBe(false);
    expect(mockNative.calls[mockNative.calls.length - 1]).toBe('start:JARVIS:0.5');
  });

  test('sensitivity is remembered and used on the next start', async () => {
    mockKey = 'test-access-key';
    await wake.useWakeWordStore.getState().setSensitivity(db, 0.7);
    expect(mockNative.calls).toEqual([]); // not listening, so nothing restarts
    expect(mockSettings.get('wake_word_sensitivity')).toBe('0.7');
    await wake.useWakeWordStore.getState().enable(db);
    expect(mockNative.calls).toEqual(['start:JARVIS:0.7']);
  });

  test('settings are read back when Nova opens, and nonsense sensitivity falls back to medium', async () => {
    mockSettings.set('wake_word_custom_path', 'file:///w/hey-nova.ppn');
    mockSettings.set('wake_word_custom_phrase', 'Hey Nova');
    mockSettings.set('wake_word_sensitivity', '7');
    await wake.useWakeWordStore.getState().load(db);
    expect(wake.useWakeWordStore.getState()).toMatchObject({ custom: { phrase: 'Hey Nova' }, sensitivity: 0.5 });
  });
});
