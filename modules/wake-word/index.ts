import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export interface WakeWordState {
  /** The service is on and holding the microphone for the wake word. */
  running: boolean;
  /** Listening is paused while Nova uses the microphone itself. */
  paused: boolean;
  /** The user turned the wake word on (remembered across restarts). */
  enabled: boolean;
}

export interface StartOptions {
  accessKey: string;
  /** A built-in Porcupine keyword, such as JARVIS. */
  keyword?: string;
  /** A .ppn file trained in the Picovoice Console, used instead of `keyword`. */
  keywordPath?: string;
  /** 0 to 1; higher wakes more easily but also by mistake. */
  sensitivity?: number;
  /** The phrase shown in notifications, such as "Jarvis". */
  label?: string;
}

interface Events {
  onWake: () => void;
  onError: (event: { message: string }) => void;
  onStateChange: (state: WakeWordState) => void;
  /** The phone locked or unlocked (also sent when the screen turns on or off). */
  onLockChange: (event: { locked: boolean }) => void;
  /** Voice ID setup: how much of the owner's voice has been learned, 0 to 100. */
  onEnrollProgress: (event: { percent: number }) => void;
  /** Voice ID setup ended: saved, stopped (neither), or failed with a message. */
  onEnrollDone: (event: { saved: boolean; error: string | null }) => void;
}

interface NovaWakeWordModule {
  getState(): WakeWordState;
  /** True while the phone is locked, even with Nova showing over the lock screen. */
  isDeviceLocked(): boolean;
  /** Android's own unlock prompt (fingerprint, face or PIN) over the lock screen; true once unlocked. */
  requestUnlock(): Promise<boolean>;
  /** Voice ID (Picovoice Eagle): whether the owner's voice has been learned. */
  hasVoiceProfile(): boolean;
  deleteVoiceProfile(): void;
  /** Records the owner until their voice is learned. Pause the wake word first. */
  startVoiceEnrollment(accessKey: string): void;
  stopVoiceEnrollment(): void;
  /** How much a 16 kHz WAV recording sounds like the owner, 0 to 1, or null if there wasn't enough speech. */
  verifySpeaker(accessKey: string, wavPath: string): Promise<number | null>;
  /** Starts listening. Only while Nova is on screen (Android 14+). */
  start(options: StartOptions): void;
  stop(): void;
  pause(): void;
  resume(): void;
  takePendingWake(): boolean;
  showOverLockScreen(show: boolean): void;
  clearWakeNotification(): void;
  isIgnoringBatteryOptimizations(): boolean;
  openBatterySettings(): void;
  openAppSettings(): void;
  addListener<K extends keyof Events>(event: K, listener: Events[K]): EventSubscription;
}

/** Android only, and null on a build made before this module was added. */
export const NovaWakeWord = requireOptionalNativeModule<NovaWakeWordModule>('NovaWakeWord');
