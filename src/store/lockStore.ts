import { AppState } from 'react-native';
import { create } from 'zustand';

import { NovaWakeWord } from '../../modules/wake-word';

/**
 * Whether the phone is locked. After the wake word, Nova shows over the
 * lock screen, where anyone holding the phone could talk to it or tap
 * around. While locked, Nova hides the user's things from the screen and
 * from the AI, until the owner unlocks with fingerprint, face or PIN, or
 * Voice ID recognises the owner's voice.
 */

/** How long a recognised voice is trusted after its last matching request. */
export const VOICE_TRUST_MS = 2 * 60_000;

interface LockState {
  /** The phone is locked, even if Nova is showing over the lock screen. Always false off Android. */
  locked: boolean;
  /** Android's unlock prompt is on screen. */
  unlocking: boolean;
  /** Until when (ms) the owner's voice is trusted while locked; 0 when it isn't. */
  trustedUntil: number;
  /** Locked, but the owner's voice was recognised moments ago: their things may be read, not changed. */
  voiceTrusted: () => boolean;
  /** Notes, files, past chats, memories and reminders are off limits to the screen and the AI. */
  restricted: () => boolean;
  /**
   * The result of a Voice ID check while locked: a match trusts the speaker
   * for VOICE_TRUST_MS, a different voice ends the trust at once, and null
   * (too little speech to tell) leaves it as it is.
   */
  trustVoice: (match: boolean | null) => void;
  /** Reads the lock state again. */
  refresh: () => void;
  /** Shows Android's own unlock prompt over the lock screen. True once the phone is unlocked. */
  requestUnlock: () => Promise<boolean>;
}

let pending: Promise<boolean> | null = null;
let trustTimer: ReturnType<typeof setTimeout> | null = null;

export const useLockStore = create<LockState>((set, get) => {
  /** Locking or unlocking always starts over without trust. */
  const setLocked = (locked: boolean) => {
    if (locked === get().locked) return;
    if (trustTimer) clearTimeout(trustTimer);
    trustTimer = null;
    set({ locked, trustedUntil: 0 });
  };

  return {
    locked: NovaWakeWord?.isDeviceLocked() ?? false,
    unlocking: false,
    trustedUntil: 0,

    voiceTrusted: () => get().locked && Date.now() < get().trustedUntil,

    restricted: () => get().locked && !get().voiceTrusted(),

    trustVoice: (match) => {
      if (match === null || !get().locked) return;
      if (trustTimer) clearTimeout(trustTimer);
      trustTimer = null;
      if (!match) {
        set({ trustedUntil: 0 });
        return;
      }
      const until = Date.now() + VOICE_TRUST_MS;
      set({ trustedUntil: until });
      // So the screen and the next request see the trust end on time.
      trustTimer = setTimeout(() => {
        trustTimer = null;
        if (get().trustedUntil === until) set({ trustedUntil: 0 });
      }, VOICE_TRUST_MS);
    },

    refresh: () => setLocked(NovaWakeWord?.isDeviceLocked() ?? false),

    requestUnlock: async () => {
      const wake = NovaWakeWord;
      if (!wake) return true;
      // Asked twice at once, both wait for the one prompt.
      pending ??= (async () => {
        set({ unlocking: true });
        try {
          const unlocked = await wake.requestUnlock();
          // Android has just said so; don't wait for the broadcast.
          if (unlocked) setLocked(false);
          return unlocked;
        } catch {
          return false;
        } finally {
          set({ unlocking: false });
        }
      })().finally(() => {
        pending = null;
      });
      return pending;
    },
  };
});

/** Keeps the lock state current. Call once when the app starts; returns a cleanup. */
export function initLock(): () => void {
  const wake = NovaWakeWord;
  if (!wake) return () => {};
  const store = useLockStore;
  store.getState().refresh();
  // Sent when the screen turns on or off and on unlocking: a phone put down and picked up starts again without trust.
  const lockChange = wake.addListener('onLockChange', () => {
    store.getState().trustVoice(false);
    store.getState().refresh();
  });
  // Coming to the front, such as over the lock screen after the wake word.
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') store.getState().refresh();
  });
  return () => {
    lockChange.remove();
    appState.remove();
  };
}
