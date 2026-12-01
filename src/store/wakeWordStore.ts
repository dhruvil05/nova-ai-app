import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState, PermissionsAndroid, Platform, type Permission } from 'react-native';
import { create } from 'zustand';

import { getSetting, setSetting } from '@/db/settingsRepo';
import { getPicovoiceKey, setPicovoiceKey } from '@/lib/secrets';
import { holdWakeWord, releaseWakeWord } from '@/services/wakeMic';

import { NovaWakeWord } from '../../modules/wake-word';
import { useVoiceStore } from './voiceStore';

/**
 * Lock-screen voice (spec §9.2): while on, a native service listens for the
 * wake word; when it hears it, Nova comes to the front and starts the same
 * voice conversation as the in-app button, then listens for the wake word again.
 */

/** The built-in Porcupine word used until a custom "Hey Nova" is added (spec §9.4). */
export const WAKE_KEYWORD = 'JARVIS';
export const WAKE_LABEL = 'Jarvis';

export const SENSITIVITIES = [
  { value: 0.3, label: 'Low', hint: 'Fewer accidental wake-ups; say it clearly' },
  { value: 0.5, label: 'Medium', hint: 'Balanced' },
  { value: 0.7, label: 'High', hint: 'Hears you from further away, but wakes by mistake more often' },
] as const;
export const DEFAULT_SENSITIVITY = 0.5;

/** A custom wake word imported from the Picovoice Console. */
export interface CustomWakeWord {
  /** file:// path of the .ppn in Nova's folder. */
  path: string;
  phrase: string;
}

interface WakeWordState {
  /** This build has the wake-word module (Android, newer builds). */
  available: boolean;
  /** The user wants Nova to listen for the wake word. */
  enabled: boolean;
  running: boolean;
  paused: boolean;
  hasKey: boolean;
  /** Replaces "Jarvis" when set. */
  custom: CustomWakeWord | null;
  sensitivity: number;
  error: string | null;
  /** The phrase Nova listens for now. */
  phrase: () => string;
  load: (db: SQLiteDatabase) => Promise<void>;
  /** Turns listening on: asks for the microphone and notifications, then starts the service. */
  enable: (db: SQLiteDatabase) => Promise<void>;
  disable: (db: SQLiteDatabase) => Promise<void>;
  saveKey: (db: SQLiteDatabase, accessKey: string) => Promise<void>;
  /** Uses a custom .ppn wake word, or "Jarvis" again with null. Restarts listening if it's on. */
  setCustom: (db: SQLiteDatabase, custom: CustomWakeWord | null) => Promise<void>;
  setSensitivity: (db: SQLiteDatabase, sensitivity: number) => Promise<void>;
  refresh: () => void;
}

/** What the native service is started with, from the current settings. */
export function startOptions(accessKey: string, { custom, sensitivity }: { custom: CustomWakeWord | null; sensitivity: number }) {
  return custom
    ? { accessKey, keywordPath: custom.path, label: custom.phrase, sensitivity }
    : { accessKey, keyword: WAKE_KEYWORD, label: WAKE_LABEL, sensitivity };
}

async function permissionsGranted(ask: boolean) {
  const needed: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  // Without notifications Android still runs the service, but the user can't see or stop it.
  if (Number(Platform.Version) >= 33) needed.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  if (!ask) return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  const results = await PermissionsAndroid.requestMultiple(needed);
  return results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
}

export const useWakeWordStore = create<WakeWordState>((set, get) => {
  /** Starts the native service if it's wanted and allowed, without asking for anything. */
  async function startService(ask: boolean) {
    if (!NovaWakeWord) return;
    const accessKey = await getPicovoiceKey();
    if (!accessKey) {
      set({ error: 'Add your Picovoice AccessKey first.' });
      return;
    }
    if (!(await permissionsGranted(ask))) {
      set({ error: 'Nova needs the microphone to listen for its wake word. Allow it in the phone’s Settings.' });
      return;
    }
    set({ error: null });
    NovaWakeWord.start(startOptions(accessKey, get()));
  }

  return {
    available: !!NovaWakeWord,
    enabled: false,
    running: false,
    paused: false,
    hasKey: false,
    custom: null,
    sensitivity: DEFAULT_SENSITIVITY,
    error: null,

    phrase: () => get().custom?.phrase ?? WAKE_LABEL,

    load: async (db) => {
      const [enabled, key, path, phrase, sensitivity] = await Promise.all([
        getSetting(db, 'wake_word_enabled'),
        getPicovoiceKey(),
        getSetting(db, 'wake_word_custom_path'),
        getSetting(db, 'wake_word_custom_phrase'),
        getSetting(db, 'wake_word_sensitivity'),
      ]);
      const level = Number(sensitivity);
      set({
        enabled: enabled === '1',
        hasKey: !!key,
        custom: path ? { path, phrase: phrase || 'Custom wake word' } : null,
        sensitivity: level > 0 && level <= 1 ? level : DEFAULT_SENSITIVITY,
      });
      get().refresh();
    },

    enable: async (db) => {
      await setSetting(db, 'wake_word_enabled', '1');
      set({ enabled: true });
      await startService(true);
    },

    disable: async (db) => {
      await setSetting(db, 'wake_word_enabled', null);
      set({ enabled: false, error: null });
      NovaWakeWord?.stop();
    },

    saveKey: async (db, accessKey) => {
      const key = accessKey.trim();
      await setPicovoiceKey(key);
      set({ hasKey: !!key, error: null });
      // A new key takes effect straight away if listening is on.
      if (key && get().enabled) await startService(false);
      if (!key && get().enabled) await get().disable(db);
    },

    setCustom: async (db, custom) => {
      await Promise.all([
        setSetting(db, 'wake_word_custom_path', custom?.path ?? null),
        setSetting(db, 'wake_word_custom_phrase', custom?.phrase ?? null),
      ]);
      set({ custom, error: null });
      if (get().enabled) await startService(false);
    },

    setSensitivity: async (db, sensitivity) => {
      await setSetting(db, 'wake_word_sensitivity', String(sensitivity));
      set({ sensitivity });
      if (get().enabled) await startService(false);
    },

    refresh: () => {
      if (!NovaWakeWord) return;
      const { running, paused } = NovaWakeWord.getState();
      set({ running, paused });
    },
  };
});

/**
 * Connects the wake-word service to the rest of Nova. Call once when the
 * app starts; returns a function that disconnects it.
 */
export function initWakeWord(db: SQLiteDatabase): () => void {
  const wake = NovaWakeWord;
  if (!wake) return () => {};
  const store = useWakeWordStore;
  /** The conversation running now was started by the wake word. */
  let fromWake = false;

  const talk = () => {
    if (useVoiceStore.getState().active) return;
    fromWake = true;
    wake.showOverLockScreen(true);
    useVoiceStore.getState().start(db);
    // If the conversation couldn't start, go back to listening for the wake word.
    if (!useVoiceStore.getState().active) {
      finishWake();
      wake.resume();
    }
  };

  /** Puts the lock screen back. Listening resumes when the microphone is let go. */
  const finishWake = () => {
    fromWake = false;
    wake.clearWakeNotification();
    wake.showOverLockScreen(false);
  };

  // A voice conversation, from any start, has the microphone; the wake word waits.
  const stopWatchingVoice = useVoiceStore.subscribe((now, before) => {
    if (now.active && !before.active) holdWakeWord('conversation');
    if (!now.active && before.active) {
      releaseWakeWord('conversation');
      if (fromWake) finishWake();
    }
  });

  /** Opened by the "Nova heard you" notification because JavaScript wasn't running then. */
  const talkIfWoken = () => {
    if (wake.takePendingWake()) talk();
  };

  /** Turns listening back on after a restart or when Nova reopens, if it's wanted. */
  const startIfWanted = async () => {
    await store.getState().load(db);
    const { enabled, running } = store.getState();
    if (enabled && !running) {
      const accessKey = await getPicovoiceKey();
      if (accessKey && (await permissionsGranted(false))) {
        wake.start(startOptions(accessKey, store.getState()));
      }
    }
  };

  const subscriptions = [
    wake.addListener('onWake', talk),
    wake.addListener('onError', ({ message }) => store.setState({ error: message })),
    wake.addListener('onStateChange', ({ running, paused, enabled }) => {
      store.setState({ running, paused });
      // Turned off from the notification's "Turn off" button.
      if (!enabled && store.getState().enabled) {
        store.setState({ enabled: false });
        void setSetting(db, 'wake_word_enabled', null);
      }
    }),
  ];
  const appState = AppState.addEventListener('change', (next) => {
    if (next !== 'active') return;
    talkIfWoken();
    void startIfWanted();
  });

  talkIfWoken();
  void startIfWanted();

  return () => {
    subscriptions.forEach((s) => s.remove());
    appState.remove();
    stopWatchingVoice();
  };
}
