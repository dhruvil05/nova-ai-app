import type { SQLiteDatabase } from 'expo-sqlite';
import { PermissionsAndroid } from 'react-native';
import { create } from 'zustand';

import { getSetting, setSetting } from '@/db/settingsRepo';
import { getPicovoiceKey } from '@/lib/secrets';
import { canRecordSpeech, startDictation } from '@/services/dictation';
import { scoreRecording } from '@/services/voiceId';
import { holdWakeWord, releaseWakeWord } from '@/services/wakeMic';

import { NovaWakeWord } from '../../modules/wake-word';

/**
 * Voice ID setup: learning the owner's voice once, testing it, and how
 * closely a voice must match. Checking requests while the phone is locked
 * happens in the voice conversation (voiceStore) through lockStore.
 */

export const STRICTNESS = [
  { value: 0.5, label: 'Relaxed', hint: 'Recognises you more easily, even with noise around, but a similar voice could pass.' },
  { value: 0.65, label: 'Normal', hint: 'Balanced.' },
  { value: 0.8, label: 'Strict', hint: 'Hardest for another voice to pass, but you may be asked for your fingerprint more often.' },
] as const;
export const DEFAULT_THRESHOLD = 0.65;

interface VoiceIdState {
  /** This phone and build can do Voice ID (Android 13 and later, newer builds). Null until checked. */
  available: boolean | null;
  hasProfile: boolean;
  enrolling: boolean;
  /** How much of the voice has been learned while enrolling, 0 to 100. */
  progress: number;
  /** A voice must score at least this to be trusted. */
  threshold: number;
  testing: boolean;
  /** The last test's score, null if there wasn't enough speech, undefined before any test. */
  lastScore: number | null | undefined;
  error: string | null;
  load: (db: SQLiteDatabase) => Promise<void>;
  startEnrollment: () => Promise<void>;
  stopEnrollment: () => void;
  remove: () => void;
  setThreshold: (db: SQLiteDatabase, threshold: number) => Promise<void>;
  /** Listens to one sentence and shows how much it sounds like the owner. */
  test: (language: string) => Promise<void>;
  /** Whether a request recording should be checked: set up and available. */
  ready: () => boolean;
}

export const useVoiceIdStore = create<VoiceIdState>((set, get) => ({
  available: null,
  hasProfile: false,
  enrolling: false,
  progress: 0,
  threshold: DEFAULT_THRESHOLD,
  testing: false,
  lastScore: undefined,
  error: null,

  ready: () => !!get().available && get().hasProfile,

  load: async (db) => {
    const [threshold, canRecord] = await Promise.all([getSetting(db, 'voice_id_threshold'), canRecordSpeech()]);
    const level = Number(threshold);
    set({
      available: !!NovaWakeWord && canRecord,
      hasProfile: NovaWakeWord?.hasVoiceProfile() ?? false,
      threshold: level > 0 && level < 1 ? level : DEFAULT_THRESHOLD,
    });
  },

  startEnrollment: async () => {
    const wake = NovaWakeWord;
    if (!wake || get().enrolling) return;
    const accessKey = await getPicovoiceKey();
    if (!accessKey) {
      set({ error: 'Add your Picovoice AccessKey first.' });
      return;
    }
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      set({ error: 'Nova needs the microphone to learn your voice.' });
      return;
    }
    set({ enrolling: true, progress: 0, error: null, lastScore: undefined });
    // The wake word lets go of the microphone while Nova learns the voice.
    holdWakeWord('voice-id');
    const progress = wake.addListener('onEnrollProgress', ({ percent }) => set({ progress: percent }));
    const done = wake.addListener('onEnrollDone', ({ saved, error }) => {
      progress.remove();
      done.remove();
      releaseWakeWord('voice-id');
      set({ enrolling: false, hasProfile: wake.hasVoiceProfile(), error, progress: saved ? 100 : 0 });
    });
    try {
      wake.startVoiceEnrollment(accessKey);
    } catch (e) {
      progress.remove();
      done.remove();
      releaseWakeWord('voice-id');
      set({ enrolling: false, error: e instanceof Error ? e.message : String(e) });
    }
  },

  stopEnrollment: () => NovaWakeWord?.stopVoiceEnrollment(),

  remove: () => {
    NovaWakeWord?.deleteVoiceProfile();
    set({ hasProfile: false, progress: 0, lastScore: undefined, error: null });
  },

  setThreshold: async (db, threshold) => {
    set({ threshold });
    await setSetting(db, 'voice_id_threshold', String(threshold));
  },

  test: async (language) => {
    if (get().testing || !get().ready()) return;
    set({ testing: true, error: null, lastScore: undefined });
    try {
      const audioUri = await new Promise<string | undefined>((resolve, reject) => {
        startDictation({
          language,
          continuous: false,
          record: true,
          onText: () => {},
          onEnd: (error, uri) => (error && !uri ? reject(new Error(error)) : resolve(uri)),
        }).catch(reject);
      });
      if (!audioUri) throw new Error('Nothing was recorded. Try again and say a full sentence.');
      set({ lastScore: await scoreRecording(audioUri) });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ testing: false });
    }
  },
}));
