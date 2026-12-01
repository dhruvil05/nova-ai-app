import { describe, expect, test } from '@jest/globals';

import { batteryGuideFor } from '@/lib/batteryGuide';
import { phraseFromFileName, wakeWordFileProblem } from '@/lib/wakeWordFile';

describe('custom wake word files', () => {
  test('the phrase comes from the Picovoice Console file name', () => {
    expect(phraseFromFileName('Hey-Nova_en_android_v4_0_0.ppn')).toBe('Hey Nova');
    expect(phraseFromFileName('ok_nova_en_android.ppn')).toBe('ok nova');
    expect(phraseFromFileName('Nova.ppn')).toBe('Nova');
    expect(phraseFromFileName('.ppn')).toBe('Custom wake word');
  });

  test('an English Android file for Porcupine 4 is accepted', () => {
    expect(wakeWordFileProblem('Hey-Nova_en_android_v4_0_0.ppn')).toBeNull();
    expect(wakeWordFileProblem('my-word.ppn')).toBeNull();
  });

  test('files that won’t work are explained', () => {
    expect(wakeWordFileProblem('Hey-Nova_en_android_v4_0_0.zip')).toMatch(/\.ppn file/);
    expect(wakeWordFileProblem('Hey-Nova_en_ios_v4_0_0.ppn')).toMatch(/iPhone.*Android version/);
    expect(wakeWordFileProblem('Hey-Nova_en_linux_v4_0_0.ppn')).toMatch(/linux/);
    expect(wakeWordFileProblem('Namaste-Nova_hi_android_v4_0_0.ppn')).toMatch(/English/);
    expect(wakeWordFileProblem('Hey-Nova_en_android_v3_0_0.ppn')).toMatch(/Porcupine 3.*Porcupine 4/);
  });
});

describe('battery guides', () => {
  test('phone brands get their maker’s steps', () => {
    expect(batteryGuideFor('Redmi')?.name).toBe('Xiaomi');
    expect(batteryGuideFor('POCO')?.name).toBe('Xiaomi');
    expect(batteryGuideFor('samsung')?.name).toBe('Samsung');
    expect(batteryGuideFor('OnePlus')?.name).toBe('OPPO, realme and OnePlus');
    expect(batteryGuideFor('iQOO')?.name).toBe('vivo and iQOO');
    expect(batteryGuideFor('HONOR')?.name).toBe('Huawei and Honor');
  });

  test('phones close to stock Android, or unknown, need no extra steps', () => {
    expect(batteryGuideFor('google')).toBeNull();
    expect(batteryGuideFor('motorola')).toBeNull();
    expect(batteryGuideFor(undefined)).toBeNull();
  });

  test('every guide has steps', () => {
    for (const brand of ['xiaomi', 'samsung', 'oppo', 'vivo', 'huawei']) {
      expect(batteryGuideFor(brand)!.steps.length).toBeGreaterThan(0);
    }
  });
});
