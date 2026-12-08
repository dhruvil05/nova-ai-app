import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import { getSetting, setSetting } from '@/db/settingsRepo';
import { isStopCommand } from '@/lib/voiceCommands';
import { startDictation, type Dictation } from '@/services/dictation';
import { duckMusic } from '@/services/player';
import { speak, stopSpeaking } from '@/services/speech';
import { discardRecording, scoreRecording } from '@/services/voiceId';

import { useChatStore } from './chatStore';
import { useLockStore } from './lockStore';
import { useVoiceIdStore } from './voiceIdStore';

/**
 * In-app voice conversations (spec §9.1): listen to one sentence, send it
 * like a typed message, read the reply aloud, and, hands-free, listen again.
 * Saying "stop" or staying quiet for 8 seconds ends it. Music is lowered
 * for the whole conversation, so Nova can hear and be heard.
 */

export type VoicePhase = 'listening' | 'thinking' | 'speaking';

export const VOICE_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'gu-IN', label: 'Gujarati' },
] as const;

export const DEFAULT_LANGUAGE = 'en-IN';
/** Quiet this long, with nothing said, ends the conversation. */
export const SILENCE_MS = 8000;

interface VoiceState {
  active: boolean;
  phase: VoicePhase | null;
  /** Words heard so far in the sentence being listened to. */
  heard: string;
  /** Keep listening after each reply. */
  handsFree: boolean;
  language: string;
  rate: number;
  voiceId: string | undefined;
  error: string | null;
  /** The message being read aloud with its Read aloud button, if any. */
  readingId: number | null;
  /** Reads one reply aloud, or stops if it's the one being read. Music is lowered meanwhile. */
  readAloud: (id: number, text: string) => Promise<void>;
  /** Reads the voice settings. */
  load: (db: SQLiteDatabase) => Promise<void>;
  start: (db: SQLiteDatabase) => void;
  /** Ends the conversation now, whatever it's doing. */
  end: () => void;
  /** Stops reading the reply aloud; hands-free, Nova listens again. */
  skip: () => void;
  setHandsFree: (on: boolean) => void;
  setLanguage: (db: SQLiteDatabase, language: string) => Promise<void>;
  setRate: (db: SQLiteDatabase, rate: number) => Promise<void>;
  setVoice: (db: SQLiteDatabase, voiceId: string | undefined) => Promise<void>;
  clearError: () => void;
}

/** Each conversation gets a number; a step that finds a newer number has been cancelled. */
let session = 0;
let dictation: Dictation | null = null;

export const useVoiceStore = create<VoiceState>((set, get) => {
  const isCurrent = (id: number) => id === session && get().active;

  /**
   * Listens for one sentence. Resolves with what was said, or empty text
   * after a silence, and with a recording of it when `record` is set.
   */
  function listenOnce(id: number, record = false): Promise<{ text: string; error?: string; audioUri?: string }> {
    return new Promise((resolve) => {
      let heard = '';
      let settled = false;
      const finish = (result: { text: string; error?: string; audioUri?: string }) => {
        if (settled) {
          discardRecording(result.audioUri);
          return;
        }
        settled = true;
        clearTimeout(silence);
        dictation = null;
        resolve(result);
      };
      // Nothing said for a while ends the conversation (spec §9.1).
      const silence = setTimeout(() => {
        dictation?.abort();
        finish({ text: '' });
      }, SILENCE_MS);
      startDictation({
        language: get().language,
        continuous: false,
        record,
        onText: (text) => {
          heard = text;
          clearTimeout(silence);
          if (isCurrent(id)) set({ heard: text });
        },
        onEnd: (error, audioUri) => finish({ text: heard.trim(), error, audioUri }),
      })
        .then((started) => {
          if (settled || !isCurrent(id)) started.abort();
          else dictation = started;
        })
        .catch((error) => finish({ text: '', error: error instanceof Error ? error.message : String(error) }));
    });
  }

  /** The reply to the message just sent: the last assistant text after the last user message. */
  function latestReply() {
    const { messages } = useChatStore.getState();
    const lastUser = messages.findLastIndex((m) => m.role === 'user');
    return messages.slice(lastUser + 1).findLast((m) => m.role === 'assistant' && m.text.trim())?.text ?? '';
  }

  /**
   * While the phone is locked, checks whether the request was the owner's
   * voice and trusts or stops trusting it. The recording is always deleted.
   */
  async function checkVoice(audioUri: string | undefined) {
    if (!audioUri) return;
    if (!useLockStore.getState().locked) {
      discardRecording(audioUri);
      return;
    }
    try {
      const score = await scoreRecording(audioUri);
      useLockStore.getState().trustVoice(score === null ? null : score >= useVoiceIdStore.getState().threshold);
    } catch (error) {
      // Can't check (no AccessKey, Picovoice refused it): not trusted; the fingerprint still works.
      useLockStore.getState().trustVoice(false);
      useVoiceIdStore.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  async function converse(db: SQLiteDatabase, id: number) {
    duckMusic(true);
    try {
      while (isCurrent(id)) {
        set({ phase: 'listening', heard: '' });
        // Locked, each request is recorded so Voice ID can check who is speaking.
        const record = useLockStore.getState().locked && useVoiceIdStore.getState().ready();
        const { text, error, audioUri } = await listenOnce(id, record);
        if (!isCurrent(id) || error || !text || isStopCommand(text)) {
          discardRecording(audioUri);
          if (isCurrent(id) && error) set({ error });
          return;
        }

        set({ phase: 'thinking' });
        await checkVoice(audioUri);
        if (!isCurrent(id)) return;
        await useChatStore.getState().send(db, text, undefined, { voice: true });
        if (!isCurrent(id)) return;
        const chatError = useChatStore.getState().error;
        if (chatError) {
          // The error shows in the chat; reading it aloud too would repeat it.
          return;
        }

        const reply = latestReply();
        if (reply) {
          set({ phase: 'speaking' });
          const { language, rate, voiceId } = get();
          try {
            await speak(reply, { language, rate, voice: voiceId });
          } catch (speakError) {
            set({ error: speakError instanceof Error ? speakError.message : String(speakError) });
            return;
          }
        }
        if (!get().handsFree) return;
      }
    } finally {
      // Only the conversation still running tidies up; one that was ended already did.
      if (id === session) {
        duckMusic(false);
        set({ active: false, phase: null, heard: '' });
      }
    }
  }

  return {
    active: false,
    phase: null,
    heard: '',
    handsFree: true,
    language: DEFAULT_LANGUAGE,
    rate: 1,
    voiceId: undefined,
    error: null,
    readingId: null,

    readAloud: async (id, text) => {
      // A voice conversation already speaks its replies.
      if (get().active) return;
      const reading = get().readingId;
      if (reading !== null) {
        set({ readingId: null });
        await stopSpeaking();
        if (reading === id) {
          duckMusic(false);
          return;
        }
      }
      set({ readingId: id, error: null });
      duckMusic(true);
      const { language, rate, voiceId } = get();
      try {
        await speak(text, { language, rate, voice: voiceId });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
      } finally {
        // Another reply may have started meanwhile; only the one still reading tidies up.
        if (get().readingId === id) {
          set({ readingId: null });
          duckMusic(false);
        }
      }
    },

    load: async (db) => {
      const [language, rate, voiceId] = await Promise.all([
        getSetting(db, 'voice_language'),
        getSetting(db, 'voice_rate'),
        getSetting(db, 'voice_id'),
      ]);
      set({
        language: VOICE_LANGUAGES.some((l) => l.code === language) ? language! : DEFAULT_LANGUAGE,
        rate: Number(rate) > 0 ? Number(rate) : 1,
        voiceId: voiceId ?? undefined,
      });
    },

    start: (db) => {
      if (get().active) return;
      if (get().readingId !== null) {
        set({ readingId: null });
        void stopSpeaking();
      }
      const id = ++session;
      set({ active: true, error: null, heard: '' });
      void converse(db, id);
    },

    end: () => {
      if (!get().active) return;
      session++;
      dictation?.abort();
      dictation = null;
      void stopSpeaking();
      if (get().phase === 'thinking') useChatStore.getState().stop();
      duckMusic(false);
      set({ active: false, phase: null, heard: '' });
    },

    skip: () => {
      if (get().phase === 'speaking') void stopSpeaking();
    },

    setHandsFree: (on) => set({ handsFree: on }),

    setLanguage: async (db, language) => {
      set({ language, voiceId: undefined });
      await Promise.all([setSetting(db, 'voice_language', language), setSetting(db, 'voice_id', null)]);
    },

    setRate: async (db, rate) => {
      set({ rate });
      await setSetting(db, 'voice_rate', String(rate));
    },

    setVoice: async (db, voiceId) => {
      set({ voiceId });
      await setSetting(db, 'voice_id', voiceId ?? null);
    },

    clearError: () => set({ error: null }),
  };
});

/** Said when the AI asks to unlock during a voice conversation, so it's clear what to do without looking. */
export const UNLOCK_HINT = 'Unlock your phone to continue.';

useLockStore.subscribe((now, before) => {
  const voice = useVoiceStore.getState();
  if (now.unlocking && !before.unlocking && voice.active) {
    void speak(UNLOCK_HINT, { language: voice.language, rate: voice.rate, voice: voice.voiceId }).catch(() => {});
  }
});
