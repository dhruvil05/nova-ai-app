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
}

interface NovaWakeWordModule {
  getState(): WakeWordState;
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
