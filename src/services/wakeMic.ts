import { NovaWakeWord } from '../../modules/wake-word';

/**
 * The wake word and Nova's own listening (voice typing, voice
 * conversations) can't share the microphone: Android gives it to one
 * recorder at a time. Each use holds the wake word paused until it's done;
 * listening comes back when the last hold is released.
 */
const holds = new Set<string>();

export function holdWakeWord(reason: string) {
  const wasFree = holds.size === 0;
  holds.add(reason);
  if (wasFree) NovaWakeWord?.pause();
}

export function releaseWakeWord(reason: string) {
  if (!holds.delete(reason)) return;
  if (holds.size === 0) NovaWakeWord?.resume();
}
