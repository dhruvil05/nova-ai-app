import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { chat, type ChatRequest } from '@/ai/llm';
import { HISTORY_LIMIT, historyStart, systemPrompt } from '@/ai/prompt';
import { SUMMARY_BATCH, updateSummary } from '@/ai/summary';
import { addMessage, createConversation, getConversationSummary, listMessages } from '@/db/conversationsRepo';
import { migrate } from '@/db/migrate';

import { openTestDatabase } from './sqlite';

// Running summaries of long chats (spec §8.5), with a fake model in place of chat().
jest.mock('@/ai/llm', () => ({
  ...jest.requireActual<typeof import('@/ai/llm')>('@/ai/llm'),
  chat: jest.fn(),
}));
const fakeChat = jest.mocked(chat);

const PROVIDER = { kind: 'openai' as const, baseUrl: 'http://test.invalid/v1', apiKey: '', model: 'fake' };

let db: SQLiteDatabase;
let conversationId: number;
let requests: ChatRequest[];

/** Adds `count` messages, alternating user and assistant: "message 1", "message 2", … */
async function addTurns(count: number, from = 1) {
  for (let i = from; i < from + count; i++) {
    await addMessage(db, conversationId, { role: i % 2 ? 'user' : 'assistant', text: `message ${i}` });
  }
}

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  conversationId = await createConversation(db, 'Long chat');
  requests = [];
  fakeChat.mockReset();
  fakeChat.mockImplementation(async (request: ChatRequest) => {
    requests.push(request);
    return { text: `Summary #${requests.length}`, reasoning: '', toolCalls: [], stopReason: 'end' };
  });
});

describe('historyStart', () => {
  test('keeps the last messages, starting at a user message', () => {
    const roles = (list: string) => list.split('').map((r) => ({ role: { u: 'user', a: 'assistant', t: 'tool' }[r]! }));
    expect(historyStart(roles('ua'))).toBe(0);
    // 22 messages: the window would start at index 2, a user message.
    expect(historyStart(roles('ua'.repeat(11)))).toBe(2);
    // If the window would start on a tool result, it moves back to the user message before it.
    const withTools = roles('u' + 'at'.repeat(HISTORY_LIMIT));
    expect(withTools[historyStart(withTools)].role).toBe('user');
  });
});

describe('updateSummary', () => {
  test(`waits until ${SUMMARY_BATCH} messages have dropped out of the context`, async () => {
    await addTurns(HISTORY_LIMIT + SUMMARY_BATCH - 1);
    expect(await updateSummary(db, conversationId, PROVIDER)).toBe(false);
    expect(fakeChat).not.toHaveBeenCalled();
  });

  test('summarises exactly the messages that dropped out, then remembers where it stopped', async () => {
    await addTurns(30);
    const messages = await listMessages(db, conversationId);
    const firstKept = messages[historyStart(messages)];

    expect(await updateSummary(db, conversationId, PROVIDER)).toBe(true);
    const sent = requests[0].messages[0].content as string;
    expect(sent).toContain('User: message 1\n');
    expect(sent).not.toContain(firstKept.text);
    expect(await getConversationSummary(db, conversationId)).toEqual({
      summary: 'Summary #1',
      summaryUntil: messages[historyStart(messages) - 1].id,
    });

    // Nothing new has dropped out, so there's nothing to do.
    expect(await updateSummary(db, conversationId, PROVIDER)).toBe(false);
    expect(fakeChat).toHaveBeenCalledTimes(1);
  });

  test('builds on the previous summary with only the newly dropped messages', async () => {
    await addTurns(30);
    await updateSummary(db, conversationId, PROVIDER);
    await addTurns(SUMMARY_BATCH, 31);

    expect(await updateSummary(db, conversationId, PROVIDER)).toBe(true);
    const sent = requests[1].messages[0].content as string;
    expect(sent).toContain('Summary so far:\nSummary #1');
    expect(sent).not.toContain('User: message 1\n');
    expect((await getConversationSummary(db, conversationId)).summary).toBe('Summary #2');
  });

  test('leaves tool results out of the summary request', async () => {
    await addMessage(db, conversationId, { role: 'user', text: 'message 0' });
    await addMessage(db, conversationId, { role: 'tool', text: '', toolCallId: 'c1', toolName: 'search_notes', result: { secret: 'tool output' } });
    await addTurns(30);
    await updateSummary(db, conversationId, PROVIDER);
    expect(requests[0].messages[0].content).not.toContain('tool output');
  });

  test('keeps the old summary if the model fails', async () => {
    await addTurns(30);
    await updateSummary(db, conversationId, PROVIDER);
    await addTurns(SUMMARY_BATCH, 31);
    fakeChat.mockRejectedValueOnce(new Error('offline'));

    expect(await updateSummary(db, conversationId, PROVIDER)).toBe(false);
    expect((await getConversationSummary(db, conversationId)).summary).toBe('Summary #1');
  });
});

test('the summary goes into the system prompt', () => {
  expect(systemPrompt({ summary: 'The user is planning a trip to Udaipur.' })).toContain(
    'Summary of earlier messages in this chat, which you can no longer see:\nThe user is planning a trip to Udaipur.'
  );
  expect(systemPrompt({ summary: null })).not.toContain('Summary of earlier messages');
});
