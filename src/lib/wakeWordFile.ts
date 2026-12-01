/**
 * Custom wake words are .ppn files trained in the Picovoice Console (spec
 * §9.4). The Console names them like "Hey-Nova_en_android_v4_0_0.ppn":
 * phrase, language, platform and Porcupine version.
 */

const PLATFORMS = ['android', 'ios', 'linux', 'mac', 'windows', 'raspberry-pi', 'wasm', 'jetson', 'beaglebone'];

/** The phrase a .ppn file was trained for, such as "Hey Nova", from its name. */
export function phraseFromFileName(name: string) {
  const base = name.replace(/\.ppn$/i, '');
  const phrase = base
    // Drop "_en_android_v4_0_0" and similar.
    .replace(new RegExp(`_[a-z]{2}_(${PLATFORMS.join('|')})(_v[\\d_]+)?$`, 'i'), '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return phrase || 'Custom wake word';
}

/** Why a picked file can't be used as Nova's wake word, or null if it looks right. */
export function wakeWordFileProblem(name: string): string | null {
  if (!/\.ppn$/i.test(name)) return 'Choose a .ppn file downloaded from the Picovoice Console.';
  const lower = name.toLowerCase();
  const platform = PLATFORMS.find((p) => lower.includes(`_${p}`));
  if (platform && platform !== 'android') {
    return `This file is for ${platform === 'ios' ? 'iPhone' : platform}. In the Picovoice Console, download the Android version.`;
  }
  const language = lower.match(/_([a-z]{2})_android/)?.[1];
  if (language && language !== 'en') {
    return 'Nova can use English wake words for now. Train the phrase in English in the Picovoice Console.';
  }
  const version = lower.match(/_v(\d+)_/)?.[1];
  if (version && version !== '4') {
    return `This file is for Porcupine ${version}; Nova uses Porcupine 4. Download it again from the Picovoice Console for the latest version.`;
  }
  return null;
}
