import { beforeEach, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { listAiLog } from '@/ai/privacy';
import { systemPrompt } from '@/ai/prompt';
import { executeTool } from '@/ai/tools';
import { migrate } from '@/db/migrate';

import { openTestDatabase } from './sqlite';

let mockKey = 'test-key';
jest.mock('@/lib/secrets', () => ({ getSearchKey: async () => mockKey }));

let db: SQLiteDatabase;
const fetchMock = jest.fn<typeof fetch>();
const respond = (status: number, body: unknown) => fetchMock.mockResolvedValue({ ok: status < 400, status, json: async () => body } as Response);
const search = (input: Record<string, unknown>) =>
  executeTool({ id: '1', name: 'web_search', input }, { db, conversationId: 1 }, async () => true);

beforeEach(async () => {
  mockKey = 'test-key';
  fetchMock.mockReset();
  global.fetch = fetchMock;
  db = openTestDatabase();
  await migrate(db);
});

test('sends only the search words, with long numbers hidden, and logs it', async () => {
  respond(200, { results: [{ title: 'T', url: 'https://a.test', content: 'x'.repeat(5000), score: 1 }, { title: 'no address' }] });
  const result = await search({ query: 'bank of account 998877001122', recent: 'week' });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://api.tavily.com/search');
  expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
  expect(JSON.parse(String(init?.body))).toEqual({ query: 'bank of account ••••1122', max_results: 6, topic: 'general', time_range: 'week' });
  expect(result).toMatchObject({ count: 1, results: [{ title: 'T', url: 'https://a.test' }] });
  expect((result.results as { text: string }[])[0].text).toHaveLength(1200);
  expect(await listAiLog(db)).toMatchObject([{ host: 'api.tavily.com', model: 'Web search', detail: 'Searched for “bank of account ••••1122”' }]);
});

test('problems come back in words the AI can pass on', async () => {
  respond(401, {});
  expect(await search({ query: 'news' })).toMatchObject({ error: expect.stringMatching(/key was refused/) });
  respond(432, {});
  expect(await search({ query: 'news' })).toMatchObject({ error: expect.stringMatching(/used up/) });
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  expect(await search({ query: 'news' })).toMatchObject({ error: expect.stringMatching(/offline/) });
  mockKey = '';
  expect(await search({ query: 'news' })).toMatchObject({ error: expect.stringMatching(/set up/) });
});

test('the AI is told about web search only when it has it', () => {
  expect(systemPrompt()).not.toMatch(/web_search/);
  expect(systemPrompt({ webSearch: true })).toMatch(/web_search/);
});
