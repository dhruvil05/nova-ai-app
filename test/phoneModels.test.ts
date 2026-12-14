import { describe, expect, test } from '@jest/globals';

import { checkDownload, formatSize, RECOMMENDED } from '@/services/deviceModels';

const GB = 1e9;
const small = { bytes: 1.1 * GB, minRamGb: 6 };

describe('checkDownload', () => {
  test('allows a download with room to spare', () => {
    expect(checkDownload(small, 10 * GB, 8 * GB)).toEqual({});
  });

  test('stops when the model would leave under 500 MB free', () => {
    expect(checkDownload(small, 1.5 * GB, 8 * GB).error).toMatch(/Not enough free space.*1\.1 GB.*1\.5 GB/);
  });

  test('warns, without stopping, on phones with less RAM than the model needs', () => {
    const result = checkDownload(small, 10 * GB, 4 * GB);
    expect(result.error).toBeUndefined();
    expect(result.warning).toMatch(/4 GB of RAM.*6 GB/);
  });

  test('a phone reporting slightly under its boxed RAM still passes', () => {
    expect(checkDownload(small, 10 * GB, 5.6 * GB)).toEqual({});
  });

  test('unknown RAM is not a reason to warn', () => {
    expect(checkDownload(small, 10 * GB, null)).toEqual({});
  });
});

test('recommended models are .gguf files served over https from Hugging Face', () => {
  for (const model of RECOMMENDED) {
    expect(model.file).toMatch(/\.gguf$/);
    expect(model.url).toMatch(new RegExp(`^https://huggingface\\.co/.+/resolve/main/${model.file.replace(/\./g, '\\.')}$`));
  }
  expect(formatSize(RECOMMENDED[0].bytes)).toBe('1.1 GB');
  expect(formatSize(300e6)).toBe('300 MB');
});
