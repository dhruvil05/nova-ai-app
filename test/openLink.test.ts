import { describe, expect, test } from '@jest/globals';

import { linkTarget } from '@/lib/openLink';

// Links in AI replies are confirmed with this target shown, so it must be
// where the link really goes.
describe('linkTarget', () => {
  test('web links show the real host, not a decoy before @', () => {
    expect(linkTarget('https://Example.com/a?q=1')).toBe('example.com');
    expect(linkTarget('https://google.com@evil.test/steal?d=4321')).toBe('evil.test');
    expect(linkTarget('http://evil.test:8080/x')).toBe('evil.test');
  });

  test('email and phone links show the address or number', () => {
    expect(linkTarget('mailto:me%40x.test?body=secret')).toBe('me@x.test');
    expect(linkTarget('tel:+911234567890')).toBe('+911234567890');
  });

  test('other kinds of links are not opened', () => {
    for (const url of ['intent://scan#Intent;end', 'file:///sdcard/a.pdf', 'content://x', 'javascript:alert(1)', 'nova://chat', 'mailto:', 'https://']) {
      expect(linkTarget(url)).toBeNull();
    }
  });
});
