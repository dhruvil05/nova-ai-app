import { describe, expect, test } from '@jest/globals';

import { findPassages, splitPassages } from '@/lib/passages';

describe('passages', () => {
  test('cover the whole text, in order, ending at natural breaks', () => {
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${'word '.repeat(60)}`).join('\n\n');
    const passages = splitPassages(text);
    expect(passages.map((p) => p.text).join('')).toBe(text);
    for (const p of passages.slice(0, -1)) {
      expect(p.text.length).toBeLessThanOrEqual(1500);
      expect(p.text.length).toBeGreaterThan(1100);
      expect(p.text).toMatch(/\n$/);
    }
  });

  test('more different words found ranks higher than one word repeated', () => {
    const text = `${'premium '.repeat(50)}\n\n${'x '.repeat(800)}\n\nThe premium due date is 5 March.`;
    const [best] = findPassages(text, 'premium due date');
    expect(best.text).toMatch(/due date is 5 March/);
  });

  test('works for Hindi and is case-insensitive; empty queries find nothing', () => {
    expect(findPassages('बीमा की किस्त 5 मार्च को है', 'किस्त')).toHaveLength(1);
    expect(findPassages('Electricity BILL', 'bill')).toHaveLength(1);
    expect(findPassages('anything', '  ')).toEqual([]);
  });
});
