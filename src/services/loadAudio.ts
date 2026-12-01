/**
 * Loads expo-audio when music is first played, so an older build without
 * its native code still starts. Kept in its own file so tests can replace it.
 */
export function loadAudio() {
  return import('expo-audio');
}
