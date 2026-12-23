import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { redirectSystemPath } from '@/app/+native-intent';
import { readIncomingShare } from '@/services/incomingShare';

let mockPayloads: Record<string, unknown>[] = [];
const mockResolve = jest.fn(async () => [] as Record<string, unknown>[]);
jest.mock('expo-sharing', () => ({
  getSharedPayloads: () => mockPayloads,
  getResolvedSharedPayloadsAsync: () => mockResolve(),
}));
beforeEach(() => {
  mockResolve.mockReset();
});

test('a share opens the share screen; other links are left alone', () => {
  expect(redirectSystemPath({ path: 'newnova://expo-sharing', initial: true })).toMatch(/^\/share\?at=\d+$/);
  expect(redirectSystemPath({ path: 'newnova://talk', initial: false })).toBe('newnova://talk');
  expect(redirectSystemPath({ path: 'newnova://note/new?x=expo-sharing', initial: false })).toBe('newnova://note/new?x=expo-sharing');
});

describe('reading a share', () => {
  test('a link is taken as it is, without opening the page', async () => {
    mockPayloads = [{ shareType: 'url', value: ' https://a.test/x ' }];
    expect(await readIncomingShare()).toEqual({ text: 'https://a.test/x', files: [] });
    expect(mockResolve).not.toHaveBeenCalled();
  });

  test('files come with their names and an address Nova can open', async () => {
    mockPayloads = [{ shareType: 'file', value: 'content://x/1' }];
    mockResolve.mockResolvedValue([{ contentUri: 'file:/data/cache/My%20bill.pdf', originalName: 'My bill.pdf', contentMimeType: 'application/pdf' }]);
    expect(await readIncomingShare()).toEqual({
      text: '',
      files: [{ uri: 'file:///data/cache/My%20bill.pdf', name: 'My bill.pdf', mimeType: 'application/pdf' }],
    });
  });

  test('nothing readable is null', async () => {
    mockPayloads = [];
    expect(await readIncomingShare()).toBeNull();
  });
});
