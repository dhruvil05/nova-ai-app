import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@jest/globals';

import { ICONS } from '@/components/Icon';

// Icon.tsx draws Material Symbols by character code. A wrong code would show a
// different icon, so every code is checked against expo-symbols' own list.

const symbols = JSON.parse(
  readFileSync(join(__dirname, '../node_modules/expo-symbols/src/android/symbols.json'), 'utf8'),
) as Record<string, number>;

test.each(Object.entries(ICONS))('%s has the right character', (_name, { android, code }) => {
  expect(code).toBe(symbols[android]);
});
